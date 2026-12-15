import { randomUUID } from 'node:crypto'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { Anchor, MapEdge, MapNode, NodeEdit, NodeKind, NodeSaved, NodeShape } from '@easy-rss/shared'
import { placeNode } from '@/domains/boards/application/moves'
import { mustBoard, mustNode, relayout } from '@/domains/boards/application/view'
import { inboxSpot } from '@/domains/boards/domain/layout'
import type { Spot } from '@/domains/boards/domain/layout'
import { autoName } from '@/domains/boards/domain/palette'
import { insertArt } from '@/domains/boards/infrastructure/art-rows'
import { touchBoard, updateBoard } from '@/domains/boards/infrastructure/board-rows'
import { clearCard, countInbox, findAnchor, insertNode, updateNode } from '@/domains/boards/infrastructure/node-rows'
import { nextOrder } from '@/domains/boards/infrastructure/tree-rows'
import { withTx } from '@/infra/db'

export interface NodeDraft {
  kind: NodeKind
  text: string
  summary: string
  anchor: Anchor | null
  sourceId: string | null
  title: string
  color: string
  parentId?: string
  sortOrder?: number
  cardTitle?: string
  note?: string
  tagColor?: string
  isFrame?: boolean
  x?: number
  y?: number
  w?: number
  h?: number
  shape?: NodeShape
  free?: boolean
}

interface Placement {
  spot: Spot
  inbox: boolean
}

// 带 anchor 的摘录会把文章收入学习集；同画板同 anchor(articleId+pid+sid) 已存在 → 返回已有节点（edge=null）；
// 有 parentId 时挂到父节点第 sortOrder 位（默认末尾）并整树重排；画板 name 为空时用首条摘录 title 自动命名
export function addNode(boardId: string, draft: NodeDraft, now: number): NodeSaved {
  return withTx((): NodeSaved => {
    const board = mustBoard(boardId)
    if (draft.anchor) {
      insertArt(boardId, draft.anchor.articleId, now)
    }
    const dup = draft.anchor ? findAnchor(boardId, draft.anchor) : null
    if (dup) {
      return { board: mustBoard(boardId), node: dup, edge: null }
    }
    const node = _buildNode(boardId, draft, now)
    insertNode(node)
    const edge = draft.parentId ? _hang(node, draft.parentId, draft.sortOrder, now) : null
    const name = board.name || autoName(draft.title, draft.text)
    updateBoard(boardId, { name, color: board.color, updatedAt: now })
    return { board: mustBoard(boardId), node: mustNode(boardId, node.id), edge }
  })
}

export function getNode(boardId: string, nodeId: string): MapNode {
  return withTx((): MapNode => mustNode(boardId, nodeId))
}

// 拖动过坐标（且没明确给 inbox）视为已从收件区拖出；改 parentId / sortOrder 等同 move；
// 改层级、折叠或框架后整树重排坐标
export function editNode(boardId: string, nodeId: string, input: NodeEdit, now: number): MapNode {
  return withTx((): MapNode => {
    const node = mustNode(boardId, nodeId)
    updateNode({ ..._editGeom(_editText(node, input), input), updatedAt: now })
    const reshaped = _reshape(node, input, now)
    if (reshaped || input.collapsed !== undefined || input.isFrame !== undefined) {
      relayout(boardId, now)
    }
    touchBoard(boardId, now)
    return mustNode(boardId, nodeId)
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
    ..._shapeMeta(draft),
    cardId: null,
    inbox: place.inbox,
    parentId: null,
    sortOrder: draft.sortOrder ?? nextOrder(boardId, null),
    collapsed: false,
    extras: [],
    createdAt: now,
    updatedAt: now,
  }
}

function _shapeMeta(draft: NodeDraft): Pick<
  MapNode,
  'w' | 'h' | 'shape' | 'free' | 'cardTitle' | 'note' | 'tagColor' | 'isFrame'
> {
  return {
    w: draft.w ?? null,
    h: draft.h ?? null,
    shape: draft.shape ?? NODE_SHAPE.CARD,
    free: draft.free ?? false,
    cardTitle: draft.cardTitle ?? '',
    note: draft.note ?? '',
    tagColor: draft.tagColor ?? '',
    isFrame: draft.isFrame ?? false,
  }
}

function _editGeom(node: MapNode, input: NodeEdit): MapNode {
  const moved = input.x !== undefined || input.y !== undefined
  const freeDef = moved && input.parentId === undefined ? true : node.free
  return {
    ...node,
    x: input.x ?? node.x,
    y: input.y ?? node.y,
    w: _optNum(input.w, node.w),
    h: _optNum(input.h, node.h),
    shape: input.shape ?? node.shape,
    free: input.free ?? freeDef,
    inbox: _nextInbox(node.inbox, moved, input.inbox),
  }
}

function _optNum(next: number | null | undefined, cur: number | null): number | null {
  return next === undefined ? cur : next
}

function _nextInbox(cur: boolean, moved: boolean, next: boolean | undefined): boolean {
  if (next !== undefined) {
    return next
  }
  return moved ? false : cur
}

// 落点：有父节点 → 先放父节点位置（随后整树重排）；给了坐标 → 用坐标；否则进收件区卡堆
function _placeFor(boardId: string, draft: NodeDraft): Placement {
  const given = draft.x !== undefined && draft.y !== undefined ? { x: draft.x, y: draft.y } : null
  if (draft.parentId) {
    const parent = mustNode(boardId, draft.parentId)
    return { spot: given ?? { x: parent.x, y: parent.y }, inbox: false }
  }
  if (given) {
    return { spot: given, inbox: false }
  }
  return { spot: inboxSpot(countInbox(boardId)), inbox: true }
}

function _hang(node: MapNode, parentId: string, index: number | undefined, now: number): MapEdge | null {
  const edge = placeNode(node.boardId, node.id, { parentId, index }, now)
  relayout(node.boardId, now)
  return edge
}

// 改了父节点或给了 sortOrder → 重新挂靠；父节点没变且没给 sortOrder 时保持原位
function _reshape(node: MapNode, input: NodeEdit, now: number): boolean {
  const parentId = input.parentId === undefined ? node.parentId : input.parentId
  if (parentId === node.parentId && input.sortOrder === undefined) {
    return false
  }
  placeNode(node.boardId, node.id, { parentId, index: input.sortOrder }, now)
  return true
}

function _editText(node: MapNode, input: NodeEdit): MapNode {
  return {
    ...node,
    text: input.text ?? node.text,
    summary: input.summary ?? node.summary,
    color: input.color ?? node.color,
    cardTitle: input.cardTitle ?? node.cardTitle,
    note: input.note ?? node.note,
    tagColor: input.tagColor ?? node.tagColor,
    collapsed: input.collapsed ?? node.collapsed,
    isFrame: input.isFrame ?? node.isFrame,
  }
}

// 表里不存 range，只保留 articleId + pid + sid
function _bareAnchor(anchor: Anchor): Anchor {
  const base = { articleId: anchor.articleId, pid: anchor.pid }
  return anchor.sid ? { ...base, sid: anchor.sid } : base
}
