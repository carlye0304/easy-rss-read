import { NODE_SHAPE } from '@easy-rss/shared'
import type { MapNode, NodeEdit, NodeShape } from '@easy-rss/shared'
import * as api from '@/api/boards'
import * as store from '@/store/board-store'
import * as nodeFl from '@/store/canvas/node-flight'

export interface BatchMove {
  readonly id: string
  readonly x: number
  readonly y: number
}

interface PendingEdit {
  readonly id: string
  readonly rev: number
  readonly patch: NodeEdit
  readonly prev: NodeEdit
}

// 批量自由位移：单次 store 提交 0ms 落点，所有节点并发持久化且带版本门禁与失败回滚
export async function placeFreeBatch(moves: readonly BatchMove[]): Promise<void> {
  const view = store.boardStore.get().view
  if (!view || moves.length === 0) {
    return
  }
  const byId = new Map<string, MapNode>(view.nodes.map((n) => [n.id, n]))
  const patches = new Map<string, NodeEdit>()
  const pending: PendingEdit[] = []
  nodeFl.bumpTreeRev()
  for (const mv of moves) {
    const targetId = nodeFl.aliasNodeId(mv.id)
    const cur = byId.get(targetId)
    if (!cur) {
      continue
    }
    const patch: NodeEdit = { x: Math.round(mv.x), y: Math.round(mv.y), free: true, inbox: false }
    patches.set(targetId, patch)
    const rev = nodeFl.bumpNodeRev(targetId)
    if (!nodeFl.patchTempNode(targetId, patch)) {
      pending.push({ id: targetId, rev, patch, prev: _geomOf(cur) })
    }
  }
  _applyPatchMap(patches)
  await _persistBatch(view.board.id, pending)
}

// 批量切换圆角/方角：仅作用已选中的卡片/矩形节点，单次提交 0ms 生效
export async function setCornerBatch(ids: readonly string[], shape: NodeShape): Promise<void> {
  const view = store.boardStore.get().view
  if (!view || ids.length === 0) {
    return
  }
  const byId = new Map<string, MapNode>(view.nodes.map((n) => [n.id, n]))
  const patches = new Map<string, NodeEdit>()
  const pending: PendingEdit[] = []
  nodeFl.bumpTreeRev()
  for (const id of ids) {
    const targetId = nodeFl.aliasNodeId(id)
    const cur = byId.get(targetId)
    if (!cur || !_isCornerBox(cur.shape) || cur.shape === shape) {
      continue
    }
    const patch: NodeEdit = { shape }
    patches.set(targetId, patch)
    const rev = nodeFl.bumpNodeRev(targetId)
    if (!nodeFl.patchTempNode(targetId, patch)) {
      pending.push({ id: targetId, rev, patch, prev: { shape: cur.shape } })
    }
  }
  _applyPatchMap(patches)
  await _persistBatch(view.board.id, pending)
}

function _applyPatchMap(patches: ReadonlyMap<string, NodeEdit>): void {
  const view = store.boardStore.get().view
  if (!view || patches.size === 0) {
    return
  }
  const nodes = view.nodes.map((item) => {
    const patch = patches.get(item.id)
    return patch ? { ...item, ...patch } : item
  })
  store.boardStore.set({ view: { ...view, nodes } })
}

async function _persistBatch(boardId: string, list: readonly PendingEdit[]): Promise<void> {
  await Promise.all(
    list.map(async (item) => {
      try {
        const saved = await api.editNode(boardId, item.id, item.patch)
        if (nodeFl.isNodeRev(item.id, item.rev)) {
          store.replaceLocal(saved)
        }
      } catch {
        if (nodeFl.isNodeRev(item.id, item.rev)) {
          store.patchLocalNode(item.id, item.prev)
        }
      }
    }),
  )
}

function _geomOf(cur: MapNode): NodeEdit {
  return {
    x: cur.x,
    y: cur.y,
    w: cur.w,
    h: cur.h,
    free: cur.free,
    inbox: cur.inbox,
  }
}

function _isCornerBox(shape: NodeShape): boolean {
  return shape === NODE_SHAPE.CARD || shape === NODE_SHAPE.RECT
}
