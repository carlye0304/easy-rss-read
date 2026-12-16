import { NODE_KIND } from '@easy-rss/shared'
import type { MapNode, NodeEdit, NodeShape } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { LAYER_DIR } from '@/domain/board'
import type { LayerDir, NodeBox } from '@/domain/board'
import { bucketTree } from '@/domain/tree/forest'
import { applyLocalMove } from '@/domain/tree/moves'
import * as store from '@/store/board-store'

const TEMP_PREFIX = 'tmp-node-'
const SIZE_MIN = 44
const SIZE_MAX = 2400
const RAND_MAX = 1000
const nodeRev = new Map<string, number>()

// 自由定位节点：松手即停留在画布精确坐标，带版本门禁防慢网络回弹
export async function placeFreeNode(nodeId: string, x: number, y: number): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const rx = Math.round(x)
  const ry = Math.round(y)
  const patch: NodeEdit = { x: rx, y: ry, free: true, inbox: false }
  const rev = _bumpRev(nodeId)
  store.patchLocalNode(nodeId, patch)
  if (nodeId.startsWith(TEMP_PREFIX)) {
    return
  }
  const saved = await api.editNode(view.board.id, nodeId, patch)
  if (nodeRev.get(nodeId) === rev) {
    store.replaceLocal(saved)
  }
}

export async function resizeNode(nodeId: string, box: NodeBox): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const patch: NodeEdit = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    w: _clampSize(box.w),
    h: _clampSize(box.h),
    free: true,
    inbox: false,
  }
  const rev = _bumpRev(nodeId)
  store.patchLocalNode(nodeId, patch)
  if (nodeId.startsWith(TEMP_PREFIX)) {
    return
  }
  const saved = await api.editNode(view.board.id, nodeId, patch)
  if (nodeRev.get(nodeId) === rev) {
    store.replaceLocal(saved)
  }
}

export async function resetNodeSize(nodeId: string): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const patch: NodeEdit = { w: null, h: null }
  const rev = _bumpRev(nodeId)
  store.patchLocalNode(nodeId, patch)
  if (nodeId.startsWith(TEMP_PREFIX)) {
    return
  }
  const saved = await api.editNode(view.board.id, nodeId, patch)
  if (nodeRev.get(nodeId) === rev) {
    store.replaceLocal(saved)
  }
}

// 拖拽绘形松手即时乐观创建空文本节点（零占位文字、零网络等待、单次 POST 合并）
export async function addDrawnShape(shape: NodeShape, box: NodeBox): Promise<string | null> {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view) {
    return null
  }
  const rx = Math.round(box.x)
  const ry = Math.round(box.y)
  const rw = _clampSize(box.w)
  const rh = _clampSize(box.h)
  const tempId = `${TEMP_PREFIX}${String(Date.now())}-${String(Math.floor(Math.random() * RAND_MAX))}`
  const local = _makeTempNode(view.board.id, tempId, shape, { x: rx, y: ry, w: rw, h: rh })
  _insertLocal(local)
  try {
    const saved = await api.addNode(view.board.id, {
      kind: NODE_KIND.TOPIC,
      cardTitle: '',
      text: '',
      note: '',
      shape,
      free: true,
      x: rx,
      y: ry,
      w: rw,
      h: rh,
    })
    _mergeSaved(tempId, saved.node, saved.board)
    return saved.node.id
  } catch {
    _dropLocal(tempId)
    return null
  }
}

export async function setNodeShape(nodeId: string, shape: NodeShape): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  store.patchLocalNode(nodeId, { shape })
  if (nodeId.startsWith(TEMP_PREFIX)) {
    return
  }
  store.replaceLocal(await api.editNode(view.board.id, nodeId, { shape }))
}

export async function saveEdgeLabel(edgeId: string, label: string): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  store.applyView(await api.editEdge(view.board.id, edgeId, label))
}

// 调整图形/节点叠放层级（置于顶层/底层、上移/下移一层），同时保持自由节点坐标与宽高不变
export async function moveNodeLayer(nodeId: string, dir: LayerDir): Promise<void> {
  const view = store.boardStore.get().view
  const target = view?.nodes.find((item) => item.id === nodeId)
  if (!view || !target) {
    return
  }
  const sibs = bucketTree(view.nodes).get(target.parentId) ?? []
  const idx = sibs.findIndex((item) => item.id === nodeId)
  const next = _layerIdx(idx, sibs.length, dir)
  if (idx < 0 || next === idx) {
    return
  }
  const slot = { parentId: target.parentId, index: next }
  store.boardStore.set({ view: { ...view, nodes: applyLocalMove(view.nodes, nodeId, slot) } })
  if (nodeId.startsWith(TEMP_PREFIX)) {
    return
  }
  store.applyView(await api.moveNode(view.board.id, nodeId, slot))
}

function _layerIdx(cur: number, len: number, dir: LayerDir): number {
  const last = Math.max(0, len - 1)
  if (dir === LAYER_DIR.FRONT) {
    return last
  }
  if (dir === LAYER_DIR.BACK) {
    return 0
  }
  return dir === LAYER_DIR.UP ? Math.min(last, cur + 1) : Math.max(0, cur - 1)
}

function _bumpRev(id: string): number {
  const next = (nodeRev.get(id) ?? 0) + 1
  nodeRev.set(id, next)
  return next
}

function _clampSize(val: number): number {
  return Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(val)))
}

function _makeTempNode(
  boardId: string,
  id: string,
  shape: NodeShape,
  box: NodeBox,
): MapNode {
  const now = Date.now()
  return {
    id,
    boardId,
    kind: NODE_KIND.TOPIC,
    text: '',
    summary: '',
    color: '',
    anchor: null,
    sourceId: null,
    title: '',
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    shape,
    free: true,
    cardId: null,
    inbox: false,
    parentId: null,
    sortOrder: 0,
    collapsed: false,
    cardTitle: '',
    note: '',
    tagColor: '',
    isFrame: false,
    extras: [],
    createdAt: now,
    updatedAt: now,
  }
}

function _insertLocal(node: MapNode): void {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view) {
    return
  }
  store.boardStore.set({
    view: { ...view, nodes: [...view.nodes, node] },
    selectedId: node.id,
    selectedIds: [node.id],
    mountId: node.id,
    multi: false,
  })
}

function _mergeSaved(
  tempId: string,
  saved: MapNode,
  board: store.BoardSnap['board'],
): void {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view) {
    return
  }
  const nodes = view.nodes.map((item) => (item.id === tempId ? saved : item))
  const boards = board ? snap.boards.map((b) => (b.id === board.id ? board : b)) : snap.boards
  store.boardStore.set({
    boards,
    board: board ?? snap.board,
    view: { ...view, board: board ?? view.board, nodes },
    selectedId: snap.selectedId === tempId ? saved.id : snap.selectedId,
    selectedIds: snap.selectedIds.map((id) => (id === tempId ? saved.id : id)),
    mountId: snap.mountId === tempId ? saved.id : snap.mountId,
  })
}

function _dropLocal(tempId: string): void {
  const snap = store.boardStore.get()
  const view = snap.view
  if (!view) {
    return
  }
  store.boardStore.set({
    view: { ...view, nodes: view.nodes.filter((item) => item.id !== tempId) },
    selectedIds: snap.selectedIds.filter((id) => id !== tempId),
    selectedId: snap.selectedId === tempId ? null : snap.selectedId,
    mountId: snap.mountId === tempId ? null : snap.mountId,
  })
}
