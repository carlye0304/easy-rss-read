import { NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { NodeEdit, NodeShape } from '@easy-rss/shared'
import * as api from '@/api/boards'
import type { NodeBox } from '@/domain/board'
import * as store from '@/store/board-store'

const HALF = 0.5

const SHAPE_TITLES: Readonly<Record<NodeShape, string>> = Object.freeze({
  [NODE_SHAPE.CARD]: '步骤节点',
  [NODE_SHAPE.PILL]: '开始 / 结束',
  [NODE_SHAPE.DIAMOND]: '条件判断？',
  [NODE_SHAPE.TEXT]: '自由批注',
})

const DEF_SHAPE_SIZE: Readonly<Record<NodeShape, { readonly w: number; readonly h: number }>> = Object.freeze({
  [NODE_SHAPE.CARD]: { w: 196, h: 92 },
  [NODE_SHAPE.PILL]: { w: 172, h: 44 },
  [NODE_SHAPE.DIAMOND]: { w: 184, h: 86 },
  [NODE_SHAPE.TEXT]: { w: 168, h: 52 },
})

// 自由定位节点：松手即停留在画布精确坐标，不再被强制吸回树形列
export async function placeFreeNode(nodeId: string, x: number, y: number): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const rx = Math.round(x)
  const ry = Math.round(y)
  const patch: NodeEdit = { x: rx, y: ry, free: true, inbox: false }
  store.patchLocalNode(nodeId, patch)
  store.replaceLocal(await api.editNode(view.board.id, nodeId, patch))
}

export async function resizeNode(nodeId: string, box: NodeBox): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const patch: NodeEdit = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    w: Math.round(box.w),
    h: Math.round(box.h),
    free: true,
    inbox: false,
  }
  store.patchLocalNode(nodeId, patch)
  store.replaceLocal(await api.editNode(view.board.id, nodeId, patch))
}

export async function resetNodeSize(nodeId: string): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const patch: NodeEdit = { w: null, h: null }
  store.patchLocalNode(nodeId, patch)
  store.replaceLocal(await api.editNode(view.board.id, nodeId, patch))
}

export async function addShapeNode(shape: NodeShape, x: number, y: number): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const size = DEF_SHAPE_SIZE[shape]
  const saved = await api.addNode(view.board.id, {
    kind: NODE_KIND.TOPIC,
    cardTitle: SHAPE_TITLES[shape],
    text: '',
    shape,
    free: true,
    x: Math.round(x - size.w * HALF),
    y: Math.round(y - size.h * HALF),
    w: size.w,
    h: size.h,
  })
  store.commitView(await api.fetchBoard(view.board.id), saved.node.id)
}

export async function setNodeShape(nodeId: string, shape: NodeShape): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  store.patchLocalNode(nodeId, { shape })
  store.replaceLocal(await api.editNode(view.board.id, nodeId, { shape }))
}

export async function saveEdgeLabel(edgeId: string, label: string): Promise<void> {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  store.applyView(await api.editEdge(view.board.id, edgeId, label))
}
