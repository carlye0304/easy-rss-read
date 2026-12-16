import { randomUUID } from 'node:crypto'
import { EDGE_KIND } from '@easy-rss/shared'
import type { BoardView, EdgeIn, MapEdge, MapNode, NodeMoveIn } from '@easy-rss/shared'
import { mustBoard, mustNode, readView, relayout } from '@/domains/boards/application/view'
import { insertAt, kidsOf, subtreeOf } from '@/domains/boards/domain/tree'
import { touchBoard } from '@/domains/boards/infrastructure/board-rows'
import {
  deleteEdge,
  deleteNodeEdges,
  dropParent,
  findEdge,
  insertEdge,
  patchEdgeLbl,
  readEdges,
} from '@/domains/boards/infrastructure/edge-rows'
import { deleteNode, readNodes } from '@/domains/boards/infrastructure/node-rows'
import { leaveInbox, setPlace } from '@/domains/boards/infrastructure/tree-rows'
import { withTx } from '@/infra/db'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

// parentId = null 表示根；index 省略 = 排到新兄弟末尾
export interface Slot {
  parentId: string | null
  index?: number
}

// 拖拽成子 / 同级排序 / Tab 降级 / Shift+Tab 升级：挂好后整棵树重排坐标
export function moveNode(boardId: string, nodeId: string, input: NodeMoveIn, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    placeNode(boardId, nodeId, { parentId: input.parentId, index: input.index }, now)
    relayout(boardId, now)
    return readView(boardId)
  })
}

// 把节点挂到新父节点下第 index 位：禁止挂进自身或后代，重排新旧兄弟序号，同步 child 边，
// 节点和新父节点都离开收件区；不改坐标（调用方按需 relayout）
export function placeNode(boardId: string, nodeId: string, slot: Slot, now: number): MapEdge | null {
  const nodes = readNodes(boardId)
  const node = nodes.find((item) => item.id === nodeId) ?? _missing()
  const parentId = slot.parentId
  if (parentId !== null) {
    _checkParent(nodes, nodeId, parentId)
  }
  if (node.parentId !== parentId) {
    _writeOrder(_otherKids(nodes, node.parentId, nodeId), node.parentId, now)
  }
  const sibs = _otherKids(nodes, parentId, nodeId)
  _writeOrder(insertAt(sibs, nodeId, slot.index ?? sibs.length), parentId, now)
  leaveInbox(nodeId, now)
  if (parentId !== null) {
    leaveInbox(parentId, now)
  }
  return _syncEdge(boardId, nodeId, parentId, now)
}

// 删除节点时一并删掉与它相连的连线；它的子节点按原位置升到它的父节点下
export function dropNode(boardId: string, nodeId: string, now: number): BoardView {
  return withTx((): BoardView => {
    const node = mustNode(boardId, nodeId)
    const nodes = readNodes(boardId)
    const kids = kidsOf(nodes, nodeId)
    const at = kidsOf(nodes, node.parentId).findIndex((item) => item.id === nodeId)
    deleteNodeEdges(nodeId)
    deleteNode(nodeId)
    for (const [index, kid] of kids.entries()) {
      placeNode(boardId, kid.id, { parentId: node.parentId, index: at + index }, now)
    }
    if (kids.length > 0) {
      relayout(boardId, now)
    }
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

// child 边会把子节点改挂到新父节点下（禁止成环），两端节点都离开收件区；同样的边已存在则直接返回
export function addEdge(boardId: string, input: EdgeIn, now: number): MapEdge {
  return withTx((): MapEdge => {
    const from = mustNode(boardId, input.from)
    const to = mustNode(boardId, input.to)
    if (from.id === to.id) {
      fail(ERR_CODE.BAD_INPUT, 'Edge must join two nodes')
    }
    const draft = {
      boardId,
      from: from.id,
      to: to.id,
      kind: input.kind ?? EDGE_KIND.CHILD,
      label: input.label?.trim() ?? '',
    }
    return _upsertEdge(boardId, draft, now)
  })
}

export function editEdge(boardId: string, edgeId: string, label: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    const ok = patchEdgeLbl(boardId, edgeId, label.trim())
    if (!ok) {
      fail(ERR_CODE.NOT_FOUND, 'Edge not found', HTTP_STATUS.NOT_FOUND)
    }
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

// 删 child 边 = 子节点变回根节点
export function dropEdge(boardId: string, edgeId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    const edge = readEdges(boardId).find((item) => item.id === edgeId)
    if (edge?.kind === EDGE_KIND.CHILD) {
      placeNode(boardId, edge.to, { parentId: null }, now)
    }
    deleteEdge(boardId, edgeId)
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

function _upsertEdge(
  boardId: string,
  draft: Omit<MapEdge, 'id'>,
  now: number,
): MapEdge {
  const same = findEdge(draft)
  if (same) {
    if (draft.label && draft.label !== same.label) {
      patchEdgeLbl(boardId, same.id, draft.label)
      return { ...same, label: draft.label }
    }
    return same
  }
  const linked = draft.kind === EDGE_KIND.CHILD ? placeNode(boardId, draft.to, { parentId: draft.from }, now) : null
  const edge: MapEdge = linked ?? { ...draft, id: randomUUID() }
  if (!linked) {
    insertEdge(edge, now)
  }
  touchBoard(boardId, now)
  return edge
}

function _checkParent(nodes: MapNode[], nodeId: string, parentId: string): void {
  if (!nodes.some((item) => item.id === parentId)) {
    fail(ERR_CODE.NOT_FOUND, 'Parent node not found', HTTP_STATUS.NOT_FOUND)
  }
  if (subtreeOf(nodes, nodeId).has(parentId)) {
    fail(ERR_CODE.BAD_INPUT, 'Cannot move a node under itself', HTTP_STATUS.BAD_INPUT)
  }
}

function _otherKids(nodes: MapNode[], parentId: string | null, nodeId: string): string[] {
  return kidsOf(nodes, parentId)
    .filter((item) => item.id !== nodeId)
    .map((item) => item.id)
}

function _writeOrder(ids: string[], parentId: string | null, now: number): void {
  for (const [index, id] of ids.entries()) {
    setPlace(id, parentId, index, now)
  }
}

// 一个节点只留一条 child 父边；同一父节点下重排时沿用原边 id
function _syncEdge(boardId: string, nodeId: string, parentId: string | null, now: number): MapEdge | null {
  const draft = parentId ? { boardId, from: parentId, to: nodeId, kind: EDGE_KIND.CHILD } : null
  const same = draft ? findEdge(draft) : null
  dropParent(nodeId)
  if (!draft) {
    return null
  }
  const edge: MapEdge = same ?? { ...draft, id: randomUUID(), label: '' }
  insertEdge(edge, now)
  return edge
}

function _missing(): never {
  return fail(ERR_CODE.NOT_FOUND, 'Node not found', HTTP_STATUS.NOT_FOUND)
}
