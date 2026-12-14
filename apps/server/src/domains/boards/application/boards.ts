import { randomUUID } from 'node:crypto'
import { EDGE_KIND } from '@easy-rss/shared'
import type { Board, BoardEdit, BoardIn, BoardList, BoardView, ExcerptMark } from '@easy-rss/shared'
import { mustBoard, readView } from '@/domains/boards/application/view'
import { layoutTree } from '@/domains/boards/domain/layout'
import { pickColor } from '@/domains/boards/domain/palette'
import {
  countBoards,
  insertBoard,
  readBoard,
  readBoards,
  touchBoard,
  updateBoard,
} from '@/domains/boards/infrastructure/board-rows'
import { readEdges } from '@/domains/boards/infrastructure/edge-rows'
import { readMarks, readNodes, updateNode } from '@/domains/boards/infrastructure/node-rows'
import { withTx } from '@/infra/db'

// 无画板时自动建默认画板；currentId 不存在时回落到最近更新的画板
export function listBoards(currentId: string | null, now: number): BoardList {
  return withTx((): BoardList => {
    const current = ensureBoard(currentId, now)
    return { boards: readBoards(), currentId: current.id }
  })
}

// 取指定画板；找不到时用最近更新的画板；一个都没有就建一个默认画板（名字留空，首条摘录时自动命名）
export function ensureBoard(id: string | null, now: number): Board {
  const found = id ? readBoard(id) : null
  return found ?? readBoards()[0] ?? createBoard({}, now)
}

export function createBoard(input: BoardIn, now: number): Board {
  const board: Board = {
    id: randomUUID(),
    name: input.name ?? '',
    color: input.color || pickColor(countBoards()),
    nodeCount: 0,
    createdAt: now,
    updatedAt: now,
  }
  insertBoard(board)
  return board
}

export function editBoard(id: string, input: BoardEdit, now: number): Board {
  return withTx((): Board => {
    const board = mustBoard(id)
    updateBoard(id, {
      name: input.name ?? board.name,
      color: input.color || board.color,
      updatedAt: now,
    })
    return mustBoard(id)
  })
}

export function getBoard(id: string): BoardView {
  return withTx((): BoardView => readView(id))
}

// 自动整理：收件区以外的节点按 child 边排成左→右的树，收件区节点保持不动
export function layoutBoard(boardId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    const nodes = readNodes(boardId).filter((node) => !node.inbox)
    const links = readEdges(boardId).filter((edge) => edge.kind === EDGE_KIND.CHILD)
    const spots = layoutTree(
      nodes.map((node) => node.id),
      links,
    )
    for (const node of nodes) {
      const spot = spots.get(node.id)
      if (spot) {
        updateNode({ ...node, x: spot.x, y: spot.y, updatedAt: now })
      }
    }
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

// 阅读页画板荧光底：该文章在所有画板里的摘录位置与画板色
export function excerptMarks(articleId: string): ExcerptMark[] {
  return withTx((): ExcerptMark[] => readMarks(articleId))
}
