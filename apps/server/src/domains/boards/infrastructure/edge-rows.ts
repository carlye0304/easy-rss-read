import { z } from 'zod'
import { EDGE_KIND } from '@easy-rss/shared'
import type { MapEdge } from '@easy-rss/shared'
import { db } from '@/infra/db'

const COLS = 'id, board_id, from_id, to_id, kind, label'

const INSERT_SQL = `INSERT INTO map_edges (id, board_id, from_id, to_id, kind, label, created_at)
  VALUES (@id, @boardId, @from, @to, @kind, @label, @createdAt)`
const PATCH_LBL_SQL = 'UPDATE map_edges SET label = ? WHERE board_id = ? AND id = ?'
const DELETE_SQL = 'DELETE FROM map_edges WHERE board_id = ? AND id = ?'
const NODE_EDGES_SQL = 'DELETE FROM map_edges WHERE from_id = ? OR to_id = ?'
const PARENT_DROP_SQL = 'DELETE FROM map_edges WHERE to_id = ? AND kind = ?'
const LIST_SQL = `SELECT ${COLS} FROM map_edges WHERE board_id = ? ORDER BY created_at, rowid`
const SAME_SQL = `SELECT ${COLS} FROM map_edges
  WHERE board_id = ? AND from_id = ? AND to_id = ? AND kind = ? LIMIT 1`

const rowSchema = z.object({
  id: z.string(),
  board_id: z.string(),
  from_id: z.string(),
  to_id: z.string(),
  kind: z.nativeEnum(EDGE_KIND),
  label: z.string(),
})

type EdgeRow = z.infer<typeof rowSchema>

export function insertEdge(edge: MapEdge, now: number): void {
  db()
    .prepare(INSERT_SQL)
    .run({ ...edge, createdAt: now })
}

export function deleteEdge(boardId: string, id: string): void {
  db().prepare(DELETE_SQL).run(boardId, id)
}

export function patchEdgeLbl(boardId: string, id: string, label: string): boolean {
  return db().prepare(PATCH_LBL_SQL).run(label, boardId, id).changes > 0
}

export function deleteNodeEdges(nodeId: string): void {
  db().prepare(NODE_EDGES_SQL).run(nodeId, nodeId)
}

// 一个节点只挂在一个父节点下：重新挂靠前先删掉旧的父边
export function dropParent(nodeId: string): void {
  db().prepare(PARENT_DROP_SQL).run(nodeId, EDGE_KIND.CHILD)
}

export function readEdges(boardId: string): MapEdge[] {
  return z.array(rowSchema).parse(db().prepare(LIST_SQL).all(boardId)).map(_toEdge)
}

export function findEdge(edge: Omit<MapEdge, 'id' | 'label'>): MapEdge | null {
  const args = [edge.boardId, edge.from, edge.to, edge.kind]
  const row = rowSchema.optional().parse(db().prepare(SAME_SQL).get(args))
  return row ? _toEdge(row) : null
}

function _toEdge(row: EdgeRow): MapEdge {
  return {
    id: row.id,
    boardId: row.board_id,
    from: row.from_id,
    to: row.to_id,
    kind: row.kind,
    label: row.label,
  }
}
