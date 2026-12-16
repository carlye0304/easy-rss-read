import { z } from 'zod'
import { db } from '@/infra/db'

export interface ArtLink {
  articleId: string
  addedAt: number
  count: number
}

const ADD_SQL = `INSERT OR IGNORE INTO board_articles (board_id, article_id, added_at, sort_order)
  SELECT @boardId, @articleId, @addedAt, COALESCE(MAX(sort_order), -1) + 1
  FROM board_articles WHERE board_id = @boardId`
const DROP_SQL = 'DELETE FROM board_articles WHERE board_id = ? AND article_id = ?'
const LIST_SQL = `SELECT a.article_id, a.added_at,
  (SELECT COUNT(*) FROM map_nodes n WHERE n.board_id = a.board_id AND n.article_id = a.article_id)
  + (SELECT COUNT(*) FROM map_nodes n, json_each(n.extra_json) j
     WHERE n.board_id = a.board_id AND json_extract(j.value, '$.anchor.articleId') = a.article_id)
  AS count
  FROM board_articles a WHERE a.board_id = ? ORDER BY a.sort_order, a.added_at`

const rowSchema = z.object({
  article_id: z.string(),
  added_at: z.number(),
  count: z.number(),
})

// 已收入的文章保持原收入时间与顺序
export function insertArt(boardId: string, articleId: string, now: number): void {
  db().prepare(ADD_SQL).run({ boardId, articleId, addedAt: now })
}

export function deleteArt(boardId: string, articleId: string): void {
  db().prepare(DROP_SQL).run(boardId, articleId)
}

// 学习集文章按收入顺序排列，count 含合并进其他卡片的附加摘录
export function readArts(boardId: string): ArtLink[] {
  const rows = z.array(rowSchema).parse(db().prepare(LIST_SQL).all(boardId))
  return rows.map((row): ArtLink => ({ articleId: row.article_id, addedAt: row.added_at, count: row.count }))
}
