import { EDGE_KIND, NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { BoardView, MapEdge, MapNode, NodeEdit, NodeIn } from '@easy-rss/shared'
import * as api from '@/api/boards'
import type { TopicDraft } from '@/domain/tree/batch'
import { applyLocalMove } from '@/domain/tree/moves'
import type { MoveSlot } from '@/domain/tree/moves'
import * as store from '@/store/board-store'
import * as edgeFl from '@/store/canvas/edge-flight'
import * as nodeFl from '@/store/canvas/node-flight'

export interface TopicSyncCtx {
  readonly slot: MoveSlot
  readonly wasClosed: boolean
}

export async function patchBoardNode(nodeId: string, patch: NodeEdit): Promise<void> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const cur = view?.nodes.find((item) => item.id === targetId)
  if (!view || !cur) {
    return
  }
  const prev: NodeEdit = {
    cardTitle: cur.cardTitle,
    note: cur.note,
    tagColor: cur.tagColor,
    collapsed: cur.collapsed,
    isFrame: cur.isFrame,
  }
  nodeFl.bumpTreeRev()
  const rev = nodeFl.bumpNodeRev(targetId)
  store.patchLocalNode(targetId, patch)
  if (nodeFl.patchTempNode(targetId, patch)) {
    return
  }
  try {
    const saved = await api.editNode(view.board.id, targetId, patch)
    if (nodeFl.isNodeRev(targetId, rev)) {
      store.replaceLocal(saved)
    }
  } catch {
    if (nodeFl.isNodeRev(targetId, rev)) {
      store.patchLocalNode(targetId, prev)
    }
  }
}

export function insertTopicNode(
  view: BoardView,
  clean: string,
  draft: TopicDraft,
  slot: MoveSlot,
): string {
  const tempId = nodeFl.nextTempNode()
  nodeFl.openNodeFlight(tempId)
  nodeFl.bumpTreeRev()
  const now = Date.now()
  const local: MapNode = {
    id: tempId,
    boardId: view.board.id,
    kind: NODE_KIND.TOPIC,
    text: '',
    summary: '',
    color: '',
    anchor: null,
    sourceId: null,
    title: '',
    x: 0,
    y: 0,
    w: null,
    h: null,
    shape: NODE_SHAPE.CARD,
    free: false,
    cardId: null,
    inbox: false,
    parentId: slot.parentId,
    sortOrder: 0,
    collapsed: false,
    cardTitle: clean,
    note: draft.note.trim(),
    tagColor: draft.tagColor,
    isFrame: false,
    extras: [],
    createdAt: now,
    updatedAt: now,
  }
  const nodes = applyLocalMove([...view.nodes, local], tempId, slot)
  store.boardStore.set({
    view: { ...view, board: { ...view.board, nodeCount: nodes.length }, nodes },
    selectedId: tempId,
    selectedIds: [tempId],
    mountId: tempId,
    multi: false,
  })
  return tempId
}

export async function syncNewTopic(
  boardId: string,
  tempId: string,
  clean: string,
  draft: TopicDraft,
  ctx: TopicSyncCtx,
): Promise<MapNode | null> {
  const pid = ctx.slot.parentId
  try {
    const realPid = pid ? await nodeFl.waitNodeId(pid) : null
    if (pid && !realPid) {
      nodeFl.failTempNode(tempId)
      return null
    }
    if (ctx.wasClosed && realPid) {
      void api.editNode(boardId, realPid, { collapsed: false }).catch(() => undefined)
    }
    const saved = await api.addNode(boardId, _topicInput(clean, draft, realPid, ctx.slot.index))
    return await nodeFl.settleTempNode(tempId, saved)
  } catch {
    _rollbackTopic(tempId, pid, ctx.wasClosed)
    return null
  }
}

export async function syncRelocate(
  prev: BoardView,
  targetId: string,
  slot: MoveSlot,
  wasClosed: boolean,
  rev: number,
): Promise<void> {
  try {
    const realPid = slot.parentId ? await nodeFl.waitNodeId(slot.parentId) : null
    if (slot.parentId && !realPid) {
      return
    }
    if (wasClosed && realPid) {
      void api.editNode(prev.board.id, realPid, { collapsed: false }).catch(() => undefined)
    }
    const next = await api.moveNode(prev.board.id, targetId, { ...slot, parentId: realPid })
    if (nodeFl.isTreeRev(rev) && !nodeFl.hasNodeFlight()) {
      store.applyView(next)
    }
  } catch {
    if (nodeFl.isTreeRev(rev)) {
      store.applyView(prev)
    }
  }
}

export async function openAsyncParent(boardId: string, parentId: string): Promise<void> {
  const realPid = await nodeFl.waitNodeId(parentId)
  if (realPid) {
    await api.editNode(boardId, realPid, { collapsed: false }).catch(() => undefined)
  }
}

export async function syncRelEdge(
  boardId: string,
  tempId: string,
  curFrom: string,
  curTo: string,
): Promise<void> {
  try {
    if (!nodeFl.isPendingNode(curFrom) && !nodeFl.isPendingNode(curTo)) {
      const saved = await api.addEdge(boardId, { from: curFrom, to: curTo, kind: EDGE_KIND.RELATION })
      await edgeFl.settleTempEdge(tempId, saved)
      return
    }
    const [realFrom, realTo] = await Promise.all([nodeFl.waitNodeId(curFrom), nodeFl.waitNodeId(curTo)])
    if (!realFrom || !realTo || edgeFl.isEdgeDropped(tempId)) {
      edgeFl.failTempEdge(tempId)
      return
    }
    const saved = await api.addEdge(boardId, { from: realFrom, to: realTo, kind: EDGE_KIND.RELATION })
    await edgeFl.settleTempEdge(tempId, saved)
  } catch {
    edgeFl.failTempEdge(tempId)
  }
}

export function restoreRelEdge(boardId: string, removed: MapEdge): void {
  const view = store.boardStore.get().view
  if (!view || view.board.id !== boardId || view.edges.some((edge) => edge.id === removed.id)) {
    return
  }
  const hasFrom = view.nodes.some((node) => node.id === removed.from)
  const hasTo = view.nodes.some((node) => node.id === removed.to)
  if (hasFrom && hasTo) {
    edgeFl.insertLocalEdge(removed)
  }
}

function _topicInput(
  clean: string,
  draft: TopicDraft,
  realPid: string | null,
  index: number | undefined,
): NodeIn {
  return {
    kind: NODE_KIND.TOPIC,
    cardTitle: clean,
    text: '',
    note: draft.note.trim(),
    tagColor: draft.tagColor,
    ...(realPid ? { parentId: realPid } : { x: 0, y: 0 }),
    ...(index !== undefined ? { sortOrder: index } : {}),
  }
}

function _rollbackTopic(tempId: string, pid: string | null, wasClosed: boolean): void {
  nodeFl.failTempNode(tempId)
  if (wasClosed && pid) {
    store.patchLocalNode(pid, { collapsed: true })
  }
}
