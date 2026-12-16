import { EDGE_KIND } from '@easy-rss/shared'
import type { Board, BoardView, MapEdge, MapNode, NodeEdit, NodeSaved } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { bucketTree } from '@/domain/tree/forest'
import { applyLocalMove } from '@/domain/tree/moves'
import type { MoveSlot } from '@/domain/tree/moves'
import * as store from '@/store/board-store'

interface NodeFlight {
  patch: NodeEdit
  slot: MoveSlot | null
  dropped: boolean
  readonly waiters: ((id: string | null) => void)[]
}

const TEMP_NODE_PRE = 'tmp-node-'
const ALIAS_LIMIT = 512

let nodeSeq = 0
let treeRev = 0
const nodeRevs = new Map<string, number>()
const nodeAlias = new Map<string, string>()
const flights = new Map<string, NodeFlight>()

export function bumpTreeRev(): number {
  treeRev += 1
  return treeRev
}

export function isTreeRev(rev: number): boolean {
  return treeRev === rev
}

export function bumpNodeRev(id: string): number {
  const key = aliasNodeId(id)
  const next = (nodeRevs.get(key) ?? 0) + 1
  nodeRevs.set(key, next)
  return next
}

export function isNodeRev(id: string, rev: number): boolean {
  return nodeRevs.get(aliasNodeId(id)) === rev
}

export function hasNodeFlight(): boolean {
  return flights.size > 0
}

export function isPendingNode(id: string): boolean {
  return flights.has(aliasNodeId(id))
}

export function aliasNodeId(id: string): string {
  return nodeAlias.get(id) ?? id
}

export function nextTempNode(): string {
  nodeSeq += 1
  return `${TEMP_NODE_PRE}${String(nodeSeq)}`
}

export function openNodeFlight(tempId: string): void {
  flights.set(tempId, { patch: {}, slot: null, dropped: false, waiters: [] })
}

export function patchTempNode(id: string, patch: NodeEdit): boolean {
  const hit = flights.get(id)
  if (!hit) {
    return false
  }
  hit.patch = { ...hit.patch, ...patch }
  return true
}

export function moveTempNode(id: string, slot: MoveSlot): boolean {
  const hit = flights.get(id)
  if (!hit) {
    return false
  }
  hit.slot = slot
  return true
}

export function dropTempNode(id: string): boolean {
  const hit = flights.get(id)
  if (!hit) {
    return false
  }
  hit.dropped = true
  return true
}

export function waitNodeId(id: string): Promise<string | null> {
  const mapped = aliasNodeId(id)
  const hit = flights.get(mapped)
  if (!hit) {
    return Promise.resolve(mapped)
  }
  if (hit.dropped) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    hit.waiters.push(resolve)
  })
}

// 临时节点保存返回后处理：合并飞行期间的拖拽与编辑变更，静默替换真实 ID 并补发修改
export async function settleTempNode(tempId: string, saved: NodeSaved): Promise<MapNode | null> {
  const hit = flights.get(tempId)
  flights.delete(tempId)
  if (hit?.dropped) {
    _wakeWaiters(hit.waiters, null)
    void api.dropNode(saved.board.id, saved.node.id).catch(() => undefined)
    return null
  }
  _rememberAlias(tempId, saved.node.id)
  const merged = _mergeSavedNode(tempId, saved.node, hit?.patch)
  _swapInStore(tempId, merged, saved.board, saved.edge)
  _wakeWaiters(hit?.waiters ?? [], saved.node.id)
  if (hit) {
    await _flushFlight(saved.board.id, saved.node.id, hit)
  }
  return merged
}

export function failTempNode(tempId: string): void {
  const hit = flights.get(tempId)
  flights.delete(tempId)
  _wakeWaiters(hit?.waiters ?? [], null)
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view) {
    return
  }
  store.commitView(dropLocalNodes(view, [tempId]))
}

// 严格对齐后端 dropNode：移除节点与关联边，并将其直接子节点按原索引提升到父层级
export function dropLocalNodes(view: BoardView, ids: readonly string[]): BoardView {
  let cur = view
  for (const rawId of ids) {
    cur = _dropSingle(cur, aliasNodeId(rawId))
  }
  return cur
}

function _dropSingle(view: BoardView, dropId: string): BoardView {
  const target = view.nodes.find((item) => item.id === dropId)
  if (!target) {
    return view
  }
  const buckets = bucketTree(view.nodes)
  const kids = buckets.get(dropId) ?? []
  const sibs = buckets.get(target.parentId) ?? []
  const at = Math.max(0, sibs.findIndex((item) => item.id === dropId))
  let nodes = _reindexSibs(view.nodes, dropId, sibs)
  for (const [idx, kid] of kids.entries()) {
    nodes = applyLocalMove(nodes, kid.id, { parentId: target.parentId, index: at + idx })
  }
  const edges = view.edges.filter((edge) => edge.from !== dropId && edge.to !== dropId)
  return {
    ...view,
    board: { ...view.board, nodeCount: nodes.length },
    nodes,
    edges,
  }
}

function _reindexSibs(
  nodes: readonly MapNode[],
  dropId: string,
  sibs: readonly MapNode[],
): MapNode[] {
  const kept = sibs.filter((item) => item.id !== dropId)
  const order = new Map(kept.map((item, idx) => [item.id, idx]))
  return nodes
    .filter((item) => item.id !== dropId)
    .map((item) => {
      const idx = order.get(item.id)
      return idx !== undefined && item.sortOrder !== idx ? { ...item, sortOrder: idx } : item
    })
}

function _rememberAlias(tempId: string, realId: string): void {
  if (nodeAlias.size >= ALIAS_LIMIT) {
    nodeAlias.clear()
  }
  nodeAlias.set(tempId, realId)
  const prevRev = nodeRevs.get(tempId)
  if (prevRev !== undefined) {
    nodeRevs.delete(tempId)
    nodeRevs.set(realId, Math.max(prevRev, nodeRevs.get(realId) ?? 0))
  }
}

function _mergeSavedNode(tempId: string, saved: MapNode, patch?: NodeEdit): MapNode {
  const cur = store.boardStore.get().view?.nodes.find((item) => item.id === tempId)
  const treePatch = cur
    ? {
        parentId: cur.parentId ? aliasNodeId(cur.parentId) : null,
        sortOrder: cur.sortOrder,
        collapsed: cur.collapsed,
      }
    : {}
  return {
    ...saved,
    ...treePatch,
    ...(patch ?? {}),
  }
}

function _swapInStore(
  tempId: string,
  merged: MapNode,
  board: Board,
  savedEdge: MapEdge | null,
): void {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view || view.board.id !== merged.boardId) {
    return
  }
  const nodes = view.nodes.map((item) => _swapNodeRef(item, tempId, merged))
  const edges = _swapEdgeRefs(view.edges, tempId, merged.id, savedEdge)
  const boards = snap.boards.map((item) => (item.id === board.id ? board : item))
  store.boardStore.set({
    boards,
    board,
    view: { ...view, board, nodes, edges },
    selectedId: snap.selectedId === tempId ? merged.id : snap.selectedId,
    selectedIds: snap.selectedIds.map((id) => (id === tempId ? merged.id : id)),
    mountId: snap.mountId === tempId ? merged.id : snap.mountId,
    focusId: snap.focusId === tempId ? merged.id : snap.focusId,
    pulseId: snap.pulseId === tempId ? merged.id : snap.pulseId,
  })
}

function _swapNodeRef(item: MapNode, tempId: string, merged: MapNode): MapNode {
  if (item.id === tempId) {
    return merged
  }
  if (item.parentId === tempId) {
    return { ...item, parentId: merged.id }
  }
  return item
}

function _swapEdgeRefs(
  edges: readonly MapEdge[],
  tempId: string,
  realId: string,
  savedEdge: MapEdge | null,
): MapEdge[] {
  const next = edges.map((edge) => _remapEdge(edge, tempId, realId))
  if (!savedEdge) {
    return next
  }
  const dup = next.some(
    (edge) => edge.id === savedEdge.id || (edge.kind === EDGE_KIND.CHILD && edge.to === realId),
  )
  return dup ? next : [...next, savedEdge]
}

function _remapEdge(edge: MapEdge, tempId: string, realId: string): MapEdge {
  if (edge.from !== tempId && edge.to !== tempId) {
    return edge
  }
  return {
    ...edge,
    from: edge.from === tempId ? realId : edge.from,
    to: edge.to === tempId ? realId : edge.to,
  }
}

async function _flushFlight(boardId: string, realId: string, hit: NodeFlight): Promise<void> {
  if (Object.keys(hit.patch).length > 0) {
    const rev = bumpNodeRev(realId)
    try {
      const updated = await api.editNode(boardId, realId, hit.patch)
      if (isNodeRev(realId, rev)) {
        store.replaceLocal(updated)
      }
    } catch {
      // 补发修改失败时保留当前乐观状态，不回弹到旧出生点
    }
  }
  if (hit.slot) {
    const pid = hit.slot.parentId ? await waitNodeId(hit.slot.parentId) : null
    await api.moveNode(boardId, realId, { ...hit.slot, parentId: pid }).catch(() => undefined)
  }
}

function _wakeWaiters(waiters: readonly ((id: string | null) => void)[], id: string | null): void {
  for (const wake of waiters) {
    wake(id)
  }
}
