import { NODE_KIND } from '@easy-rss/shared'
import type { MapNode, NodeEdit, NodeShape } from '@easy-rss/shared'
import * as api from '@/api/boards'
import { LAYER_DIR } from '@/domain/board'
import type { LayerDir, NodeBox } from '@/domain/board'
import { bucketTree } from '@/domain/tree/forest'
import { applyLocalMove } from '@/domain/tree/moves'
import type { MoveSlot } from '@/domain/tree/moves'
import * as store from '@/store/board-store'
import * as edgeFl from '@/store/canvas/edge-flight'
import * as nodeFl from '@/store/canvas/node-flight'

const SIZE_MIN = 44
const SIZE_MAX = 2400

// 自由定位节点：松手 0ms 即时落点，带版本门禁、临时节点暂存与失败回滚
export async function placeFreeNode(nodeId: string, x: number, y: number): Promise<void> {
  const patch: NodeEdit = { x: Math.round(x), y: Math.round(y), free: true, inbox: false }
  await _patchNodeGeom(nodeId, patch)
}

export async function resizeNode(nodeId: string, box: NodeBox): Promise<void> {
  const patch: NodeEdit = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    w: _clampSize(box.w),
    h: _clampSize(box.h),
    free: true,
    inbox: false,
  }
  await _patchNodeGeom(nodeId, patch)
}

export async function resetNodeSize(nodeId: string): Promise<void> {
  await _patchNodeGeom(nodeId, { w: null, h: null })
}

// 拖拽绘形松手即时乐观创建空文本节点（零占位文字、零网络等待、单次 POST 合并）
export async function addDrawnShape(shape: NodeShape, box: NodeBox): Promise<string | null> {
  const view = store.boardStore.get().view
  if (!view) {
    return null
  }
  const cleanBox: NodeBox = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    w: _clampSize(box.w),
    h: _clampSize(box.h),
  }
  const tempId = nodeFl.nextTempNode()
  nodeFl.openNodeFlight(tempId)
  nodeFl.bumpTreeRev()
  _insertLocal(_makeTempNode(view.board.id, tempId, shape, cleanBox))
  try {
    const saved = await api.addNode(view.board.id, {
      kind: NODE_KIND.TOPIC,
      cardTitle: '',
      text: '',
      note: '',
      shape,
      free: true,
      ...cleanBox,
    })
    const settled = await nodeFl.settleTempNode(tempId, saved)
    return settled?.id ?? null
  } catch {
    nodeFl.failTempNode(tempId)
    return null
  }
}

export async function setNodeShape(nodeId: string, shape: NodeShape): Promise<void> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const target = view?.nodes.find((item) => item.id === targetId)
  if (!view || !target || target.shape === shape) {
    return
  }
  const prevShape = target.shape
  nodeFl.bumpTreeRev()
  const rev = nodeFl.bumpNodeRev(targetId)
  store.patchLocalNode(targetId, { shape })
  if (nodeFl.patchTempNode(targetId, { shape })) {
    return
  }
  try {
    const saved = await api.editNode(view.board.id, targetId, { shape })
    if (nodeFl.isNodeRev(targetId, rev)) {
      store.replaceLocal(saved)
    }
  } catch {
    if (nodeFl.isNodeRev(targetId, rev)) {
      store.patchLocalNode(targetId, { shape: prevShape })
    }
  }
}

export async function saveEdgeLabel(edgeId: string, label: string): Promise<void> {
  const view = store.boardStore.get().view
  const clean = label.trim()
  const targetId = edgeFl.aliasEdgeId(edgeId)
  const cur = view?.edges.find((item) => item.id === targetId || item.id === edgeId)
  if (!view || !cur || cur.label === clean) {
    return
  }
  const prevLbl = cur.label
  edgeFl.patchLocalEdge(targetId, clean)
  if (edgeFl.patchTempEdge(targetId, clean)) {
    return
  }
  const rev = edgeFl.bumpEdgeRev(targetId)
  try {
    await api.editEdge(view.board.id, targetId, clean)
  } catch {
    if (edgeFl.isEdgeRev(targetId, rev)) {
      edgeFl.patchLocalEdge(targetId, prevLbl)
    }
  }
}

// 调整图形/节点叠放层级（0ms 本地生效，防前序慢请求回弹覆盖）
export async function moveNodeLayer(nodeId: string, dir: LayerDir): Promise<void> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const target = view?.nodes.find((item) => item.id === targetId)
  if (!view || !target) {
    return
  }
  const sibs = bucketTree(view.nodes).get(target.parentId) ?? []
  const idx = sibs.findIndex((item) => item.id === targetId)
  const next = _layerIdx(idx, sibs.length, dir)
  if (idx < 0 || next === idx) {
    return
  }
  const slot: MoveSlot = { parentId: target.parentId, index: next }
  const rev = nodeFl.bumpTreeRev()
  store.boardStore.set({ view: { ...view, nodes: applyLocalMove(view.nodes, targetId, slot) } })
  if (!nodeFl.moveTempNode(targetId, slot)) {
    await _persistLayer(view.board.id, targetId, slot, rev, view.nodes)
  }
}

async function _persistLayer(
  boardId: string,
  targetId: string,
  slot: MoveSlot,
  rev: number,
  prevNodes: readonly MapNode[],
): Promise<void> {
  try {
    const pid = slot.parentId ? await nodeFl.waitNodeId(slot.parentId) : null
    await api.moveNode(boardId, targetId, { ...slot, parentId: pid })
  } catch {
    if (nodeFl.isTreeRev(rev)) {
      _restoreNodes(boardId, prevNodes)
    }
  }
}

async function _patchNodeGeom(nodeId: string, patch: NodeEdit): Promise<void> {
  const view = store.boardStore.get().view
  const targetId = nodeFl.aliasNodeId(nodeId)
  const cur = view?.nodes.find((item) => item.id === targetId)
  if (!view || !cur) {
    return
  }
  const prev: NodeEdit = {
    x: cur.x,
    y: cur.y,
    w: cur.w,
    h: cur.h,
    free: cur.free,
    inbox: cur.inbox,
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

function _restoreNodes(boardId: string, prevNodes: readonly MapNode[]): void {
  const cur = store.boardStore.get().view
  if (cur?.board.id === boardId) {
    store.boardStore.set({ view: { ...cur, nodes: [...prevNodes] } })
  }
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
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  store.boardStore.set({
    view: {
      ...view,
      board: { ...view.board, nodeCount: view.nodes.length + 1 },
      nodes: [...view.nodes, node],
    },
    selectedId: node.id,
    selectedIds: [node.id],
    mountId: node.id,
    multi: false,
  })
}
