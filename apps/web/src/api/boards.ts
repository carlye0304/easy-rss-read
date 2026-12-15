import { GROUP_MODE } from '@easy-rss/shared'
import {
  boardListSchema,
  boardSchema,
  boardViewSchema,
  inkListSchema,
  mapEdgeSchema,
  mapNodeSchema,
  nodeCardSchema,
  nodeSavedSchema,
  strokeSchema,
} from '@easy-rss/shared'
import type {
  Board,
  BoardIn,
  BoardList,
  BoardView,
  EdgeIn,
  GroupIn,
  InkList,
  InkScope,
  InkStroke,
  InkStrokeIn,
  MapEdge,
  MapNode,
  MergeIn,
  NodeCard,
  NodeEdit,
  NodeIn,
  NodeMoveIn,
  NodeSaved,
} from '@easy-rss/shared'
import { HTTP, request, seg } from '@/api/client'

const BOARDS_URL = '/api/boards'
const INK_URL = '/api/ink'
const AI_TIMEOUT_MS = 60_000

export const CURRENT_BOARD = 'current'

export async function fetchBoards(): Promise<BoardList> {
  return request(BOARDS_URL, boardListSchema)
}

export async function createBoard(input: BoardIn): Promise<Board> {
  return request(BOARDS_URL, boardSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function fetchBoard(id: string): Promise<BoardView> {
  return request(_boardUrl(id), boardViewSchema)
}

export async function addNode(boardId: string, input: NodeIn): Promise<NodeSaved> {
  return request(`${_boardUrl(boardId)}/nodes`, nodeSavedSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function editNode(boardId: string, nodeId: string, input: NodeEdit): Promise<MapNode> {
  return request(_nodeUrl(boardId, nodeId), mapNodeSchema, {
    method: HTTP.PATCH,
    body: input,
  })
}

export async function dropNode(boardId: string, nodeId: string): Promise<BoardView> {
  return request(_nodeUrl(boardId, nodeId), boardViewSchema, { method: HTTP.DELETE })
}

export async function nodeToCard(boardId: string, nodeId: string): Promise<NodeCard> {
  return request(`${_nodeUrl(boardId, nodeId)}/to-card`, nodeCardSchema, {
    method: HTTP.POST,
    timeout: AI_TIMEOUT_MS,
  })
}

export async function addEdge(boardId: string, input: EdgeIn): Promise<MapEdge> {
  return request(`${_boardUrl(boardId)}/edges`, mapEdgeSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function editEdge(boardId: string, edgeId: string, label: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/edges/${seg(edgeId)}`, boardViewSchema, {
    method: HTTP.PATCH,
    body: { label },
  })
}

export async function dropEdge(boardId: string, edgeId: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/edges/${seg(edgeId)}`, boardViewSchema, {
    method: HTTP.DELETE,
  })
}

export async function fetchInk(scope: InkScope, scopeId: string): Promise<InkList> {
  return request(`${INK_URL}/${seg(scope)}/${seg(scopeId)}`, inkListSchema)
}

export async function postInk(scope: InkScope, scopeId: string, input: InkStrokeIn): Promise<InkStroke> {
  return request(`${INK_URL}/${seg(scope)}/${seg(scopeId)}`, strokeSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function dropInk(scope: InkScope, scopeId: string, strokeId: string): Promise<InkList> {
  return request(`${INK_URL}/${seg(scope)}/${seg(scopeId)}/${seg(strokeId)}`, inkListSchema, {
    method: HTTP.DELETE,
  })
}

// 学习集收入 / 移出文章（移出保留已有摘录节点）
export async function addBoardArt(boardId: string, articleId: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/articles`, boardViewSchema, {
    method: HTTP.POST,
    body: { articleId },
  })
}

export async function dropBoardArt(boardId: string, articleId: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/articles/${seg(articleId)}`, boardViewSchema, {
    method: HTTP.DELETE,
  })
}

// 拖拽成子 / 同级排序 / 升降级统一走 move
export async function moveNode(boardId: string, nodeId: string, input: NodeMoveIn): Promise<BoardView> {
  return request(`${_nodeUrl(boardId, nodeId)}/move`, boardViewSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function groupNodes(boardId: string, input: GroupIn): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/group`, boardViewSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function mergeNodes(boardId: string, input: MergeIn): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/merge`, boardViewSchema, {
    method: HTTP.POST,
    body: input,
  })
}

export async function autoGroup(boardId: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/auto-group`, boardViewSchema, {
    method: HTTP.POST,
    body: { mode: GROUP_MODE.ARTICLE },
  })
}

function _boardUrl(id: string): string {
  return `${BOARDS_URL}/${seg(id)}`
}

function _nodeUrl(boardId: string, nodeId: string): string {
  return `${_boardUrl(boardId)}/nodes/${seg(nodeId)}`
}
