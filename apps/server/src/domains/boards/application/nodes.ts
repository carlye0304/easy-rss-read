import { randomUUID } from 'node:crypto'
import { EDGE_KIND } from '@easy-rss/shared'
import type {
  Anchor,
  BoardView,
  EdgeIn,
  MapEdge,
  MapNode,
  NodeEdit,
  NodeKind,
  NodeSaved,
} from '@easy-rss/shared'
import { mustBoard, mustNode, readView } from '@/domains/boards/application/view'
import { childSpot, inboxSpot } from '@/domains/boards/domain/layout'
import type { Spot } from '@/domains/boards/domain/layout'
import { autoName } from '@/domains/boards/domain/palette'
import { touchBoard, updateBoard } from '@/domains/boards/infrastructure/board-rows'
import {
  deleteEdge,
  deleteNodeEdges,
  dropParent,
  findEdge,
  insertEdge,
  lastChild,
} from '@/domains/boards/infrastructure/edge-rows'
import {
  clearCard,
  countInbox,
  deleteNode,
  findAnchor,
  insertNode,
  readNode,
  updateNode,
} from '@/domains/boards/infrastructure/node-rows'
import { withTx } from '@/infra/db'
import { ERR_CODE, fail } from '@/infra/errors'

export interface NodeDraft {
  kind: NodeKind
  text: string
  summary: string
  anchor: Anchor | null
  sourceId: string | null
  title: string
  color: string
  parentId?: string
  x?: number
  y?: number
}

interface Placement {
  spot: Spot
  inbox: boolean
}

// 同画板同 anchor(articleId+pid+sid) 已存在 → 返回已有节点（edge=null）；画板 name 为空时用首条摘录 title 自动命名
export function addNode(boardId: string, draft: NodeDraft, now: number): NodeSaved {
  return withTx((): NodeSaved => {
    const board = mustBoard(boardId)
    const dup = draft.anchor ? findAnchor(boardId, draft.anchor) : null
    if (dup) {
      return { board, node: dup, edge: null }
    }
    const node = _buildNode(boardId, draft, now)
    insertNode(node)
    const edge = draft.parentId ? _linkParent(node, draft.parentId, now) : null
    const name = board.name || autoName(draft.title, draft.text)
    updateBoard(boardId, { name, color: board.color, updatedAt: now })
    return { board: mustBoard(boardId), node, edge }
  })
}

export function getNode(boardId: string, nodeId: string): MapNode {
  return withTx((): MapNode => mustNode(boardId, nodeId))
}

// 拖动过坐标（且没明确给 inbox）视为已从收件区拖出
export function editNode(boardId: string, nodeId: string, input: NodeEdit, now: number): MapNode {
  return withTx((): MapNode => {
    const node = mustNode(boardId, nodeId)
    const moved = input.x !== undefined || input.y !== undefined
    const next: MapNode = {
      ..._editText(node, input),
      x: input.x ?? node.x,
      y: input.y ?? node.y,
      inbox: input.inbox ?? (moved ? false : node.inbox),
      updatedAt: now,
    }
    updateNode(next)
    touchBoard(boardId, now)
    return next
  })
}

// 删除节点时一并删掉与它相连的所有连线
export function dropNode(boardId: string, nodeId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustNode(boardId, nodeId)
    deleteNodeEdges(nodeId)
    deleteNode(nodeId)
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

export function linkCard(boardId: string, nodeId: string, cardId: string, now: number): MapNode {
  return withTx((): MapNode => {
    const next: MapNode = { ...mustNode(boardId, nodeId), cardId, updatedAt: now }
    updateNode(next)
    touchBoard(boardId, now)
    return next
  })
}

// child 边会把子节点改挂到新父节点下，两端节点都离开收件区；同样的边已存在则直接返回
export function addEdge(boardId: string, input: EdgeIn, now: number): MapEdge {
  return withTx((): MapEdge => {
    const from = mustNode(boardId, input.from)
    const to = mustNode(boardId, input.to)
    if (from.id === to.id) {
      fail(ERR_CODE.BAD_INPUT, 'Edge must join two nodes')
    }
    const draft = { boardId, from: from.id, to: to.id, kind: input.kind ?? EDGE_KIND.CHILD }
    const same = findEdge(draft)
    if (same) {
      return same
    }
    if (draft.kind === EDGE_KIND.CHILD) {
      dropParent(to.id)
      _leaveInbox([from, to], now)
    }
    const edge: MapEdge = { ...draft, id: randomUUID() }
    insertEdge(edge, now)
    touchBoard(boardId, now)
    return edge
  })
}

export function dropEdge(boardId: string, edgeId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    deleteEdge(boardId, edgeId)
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

// 删卡后把所有画板里关联这张卡的节点 cardId 置空
export function unlinkCard(cardId: string, now: number): void {
  withTx((): void => clearCard(cardId, now))
}

function _buildNode(boardId: string, draft: NodeDraft, now: number): MapNode {
  const place = _placeFor(boardId, draft)
  return {
    id: randomUUID(),
    boardId,
    kind: draft.kind,
    text: draft.text,
    summary: draft.summary,
    color: draft.color,
    anchor: draft.anchor ? _bareAnchor(draft.anchor) : null,
    sourceId: draft.sourceId,
    title: draft.title,
    x: place.spot.x,
    y: place.spot.y,
    cardId: null,
    inbox: place.inbox,
    createdAt: now,
    updatedAt: now,
  }
}

// 落点：有父节点 → 父节点右侧、兄弟末尾；给了坐标 → 用坐标；否则进收件区卡堆
function _placeFor(boardId: string, draft: NodeDraft): Placement {
  const given = draft.x !== undefined && draft.y !== undefined ? { x: draft.x, y: draft.y } : null
  if (draft.parentId) {
    const parent = mustNode(boardId, draft.parentId)
    const lastId = lastChild(parent.id)
    const last = lastId ? readNode(boardId, lastId) : null
    return { spot: given ?? childSpot(parent, last), inbox: false }
  }
  if (given) {
    return { spot: given, inbox: false }
  }
  return { spot: inboxSpot(countInbox(boardId)), inbox: true }
}

function _linkParent(node: MapNode, parentId: string, now: number): MapEdge {
  const edge: MapEdge = {
    id: randomUUID(),
    boardId: node.boardId,
    from: parentId,
    to: node.id,
    kind: EDGE_KIND.CHILD,
  }
  insertEdge(edge, now)
  return edge
}

function _editText(node: MapNode, input: NodeEdit): MapNode {
  return {
    ...node,
    text: input.text ?? node.text,
    summary: input.summary ?? node.summary,
    color: input.color ?? node.color,
  }
}

// 表里不存 range，只保留 articleId + pid + sid
function _bareAnchor(anchor: Anchor): Anchor {
  const base = { articleId: anchor.articleId, pid: anchor.pid }
  return anchor.sid ? { ...base, sid: anchor.sid } : base
}

function _leaveInbox(nodes: MapNode[], now: number): void {
  for (const node of nodes) {
    if (node.inbox) {
      updateNode({ ...node, inbox: false, updatedAt: now })
    }
  }
}
