import type { Board, BoardView, MapNode } from '@easy-rss/shared'
import { readBoard } from '@/domains/boards/infrastructure/board-rows'
import { readEdges } from '@/domains/boards/infrastructure/edge-rows'
import { readNode, readNodes } from '@/domains/boards/infrastructure/node-rows'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

export function mustBoard(id: string): Board {
  return readBoard(id) ?? fail(ERR_CODE.NOT_FOUND, 'Board not found', HTTP_STATUS.NOT_FOUND)
}

export function mustNode(boardId: string, nodeId: string): MapNode {
  return readNode(boardId, nodeId) ?? fail(ERR_CODE.NOT_FOUND, 'Node not found', HTTP_STATUS.NOT_FOUND)
}

export function readView(boardId: string): BoardView {
  return {
    board: mustBoard(boardId),
    nodes: readNodes(boardId),
    edges: readEdges(boardId),
  }
}
