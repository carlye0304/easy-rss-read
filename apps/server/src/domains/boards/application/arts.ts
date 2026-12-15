import type { BoardView } from '@easy-rss/shared'
import { mustBoard, readView } from '@/domains/boards/application/view'
import { deleteArt, insertArt, readArts } from '@/domains/boards/infrastructure/art-rows'
import { touchBoard } from '@/domains/boards/infrastructure/board-rows'
import { readNodes } from '@/domains/boards/infrastructure/node-rows'
import { withTx } from '@/infra/db'

// 收入学习集；已收入的保持原顺序
export function addArticle(boardId: string, articleId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    insertArt(boardId, articleId, now)
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

// 移出学习集只解除绑定，画板里已有的摘录节点全部保留
export function dropArticle(boardId: string, articleId: string, now: number): BoardView {
  return withTx((): BoardView => {
    mustBoard(boardId)
    deleteArt(boardId, articleId)
    touchBoard(boardId, now)
    return readView(boardId)
  })
}

// 学习集文章 id，按收入顺序
export function boardArtIds(boardId: string): string[] {
  return withTx((): string[] => readArts(boardId).map((link) => link.articleId))
}

// 画板节点已转成的复习卡 id
export function boardCardIds(boardId: string): string[] {
  return withTx((): string[] => {
    mustBoard(boardId)
    return readNodes(boardId).flatMap((node) => (node.cardId ? [node.cardId] : []))
  })
}
