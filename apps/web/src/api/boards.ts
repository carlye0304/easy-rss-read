import {
  boardListSchema,
  boardSchema,
  boardViewSchema,
  mapEdgeSchema,
  mapNodeSchema,
  nodeCardSchema,
  nodeSavedSchema,
} from '@easy-rss/shared'
import type {
  Board,
  BoardEdit,
  BoardIn,
  BoardList,
  BoardView,
  EdgeIn,
  MapEdge,
  MapNode,
  NodeCard,
  NodeEdit,
  NodeIn,
  NodeSaved,
} from '@easy-rss/shared'
import { HTTP, request, seg } from '@/api/client'

const BOARDS_URL = '/api/boards'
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

export async function editBoard(id: string, input: BoardEdit): Promise<Board> {
  return request(_boardUrl(id), boardSchema, {
    method: HTTP.PATCH,
    body: input,
  })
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

export async function dropEdge(boardId: string, edgeId: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/edges/${seg(edgeId)}`, boardViewSchema, {
    method: HTTP.DELETE,
  })
}

export async function layoutBoard(boardId: string): Promise<BoardView> {
  return request(`${_boardUrl(boardId)}/layout`, boardViewSchema, { method: HTTP.POST })
}

function _boardUrl(id: string): string {
  return `${BOARDS_URL}/${seg(id)}`
}

function _nodeUrl(boardId: string, nodeId: string): string {
  return `${_boardUrl(boardId)}/nodes/${seg(nodeId)}`
}
