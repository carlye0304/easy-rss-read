import { INK_SCOPE, INK_TOOL, strokePtSchema } from '@easy-rss/shared'
import type { InkScope, InkStroke, StrokePt } from '@easy-rss/shared'
import { z } from 'zod'
import { db } from '@/infra/db'

const LIST_SQL = `SELECT id, scope_kind, scope_id, tool, color, width, points_json, created_at
  FROM ink_strokes WHERE scope_kind = ? AND scope_id = ? ORDER BY created_at ASC, rowid ASC`
const INSERT_SQL = `INSERT INTO ink_strokes
  (id, scope_kind, scope_id, tool, color, width, points_json, created_at)
  VALUES (@id, @scope, @scopeId, @tool, @color, @width, @points, @createdAt)`
const DELETE_SQL = 'DELETE FROM ink_strokes WHERE scope_kind = ? AND scope_id = ? AND id = ?'

const ptsSchema = z.array(strokePtSchema)

const rowSchema = z.object({
  id: z.string(),
  scope_kind: z.nativeEnum(INK_SCOPE),
  scope_id: z.string(),
  tool: z.nativeEnum(INK_TOOL),
  color: z.string(),
  width: z.number(),
  points_json: z.string(),
  created_at: z.number().int(),
})

type StrokeRow = z.infer<typeof rowSchema>

export function listStrokeRows(scope: InkScope, scopeId: string): InkStroke[] {
  return z.array(rowSchema).parse(db().prepare(LIST_SQL).all(scope, scopeId)).map(_toStroke)
}

export function saveStrokeRow(stroke: InkStroke): void {
  db()
    .prepare(INSERT_SQL)
    .run({
      id: stroke.id,
      scope: stroke.scope,
      scopeId: stroke.scopeId,
      tool: stroke.tool,
      color: stroke.color,
      width: stroke.width,
      points: JSON.stringify(stroke.points),
      createdAt: stroke.createdAt,
    })
}

export function dropStrokeRow(scope: InkScope, scopeId: string, id: string): void {
  db().prepare(DELETE_SQL).run(scope, scopeId, id)
}

function _toStroke(row: StrokeRow): InkStroke {
  return {
    id: row.id,
    scope: row.scope_kind,
    scopeId: row.scope_id,
    tool: row.tool,
    color: row.color,
    width: row.width,
    points: _parsePts(row.points_json),
    createdAt: row.created_at,
  }
}

function _parsePts(raw: string): StrokePt[] {
  try {
    const parsed = ptsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}
