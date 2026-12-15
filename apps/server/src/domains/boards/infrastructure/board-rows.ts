import { z } from 'zod'
import type { Board } from '@easy-rss/shared'
import { db } from '@/infra/db'

export interface BoardFields {
  name: string
  color: string
  updatedAt: number
}

const COLS = `b.id, b.name, b.color, b.created_at, b.updated_at,
  (SELECT COUNT(*) FROM map_nodes n WHERE n.board_id = b.id) AS node_count,
  (SELECT COUNT(*) FROM board_articles a WHERE a.board_id = b.id) AS art_count`

const INSERT_SQL = `INSERT INTO boards (id, name, color, created_at, updated_at)
  VALUES (@id, @name, @color, @createdAt, @updatedAt)`
const UPDATE_SQL = `UPDATE boards SET name = @name, color = @color, updated_at = @updatedAt
  WHERE id = @id`
const TOUCH_SQL = 'UPDATE boards SET updated_at = ? WHERE id = ?'
const BY_ID_SQL = `SELECT ${COLS} FROM boards b WHERE b.id = ?`
const LIST_SQL = `SELECT ${COLS} FROM boards b ORDER BY b.updated_at DESC, b.rowid DESC`
const COUNT_SQL = 'SELECT COUNT(*) AS n FROM boards'

const rowSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  created_at: z.number(),
  updated_at: z.number(),
  node_count: z.number(),
  art_count: z.number(),
})

const countSchema = z.object({ n: z.number() })

type BoardRow = z.infer<typeof rowSchema>

export function insertBoard(board: Board): void {
  db().prepare(INSERT_SQL).run(board)
}

export function updateBoard(id: string, fields: BoardFields): void {
  db()
    .prepare(UPDATE_SQL)
    .run({ ...fields, id })
}

export function touchBoard(id: string, now: number): void {
  db().prepare(TOUCH_SQL).run(now, id)
}

export function readBoard(id: string): Board | null {
  const row = rowSchema.optional().parse(db().prepare(BY_ID_SQL).get(id))
  return row ? _toBoard(row) : null
}

// 最近更新的画板排在最前
export function readBoards(): Board[] {
  return z.array(rowSchema).parse(db().prepare(LIST_SQL).all()).map(_toBoard)
}

export function countBoards(): number {
  return countSchema.parse(db().prepare(COUNT_SQL).get()).n
}

function _toBoard(row: BoardRow): Board {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    nodeCount: row.node_count,
    artCount: row.art_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
