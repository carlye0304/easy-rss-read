import { randomUUID } from 'node:crypto'
import type { InkList, InkScope, InkStroke, InkStrokeIn } from '@easy-rss/shared'
import { dropStrokeRow, listStrokeRows, saveStrokeRow } from '@/domains/boards/infrastructure/ink-rows'

export function getStrokes(scope: InkScope, scopeId: string): InkList {
  return { strokes: listStrokeRows(scope, scopeId) }
}

export function addStroke(
  scope: InkScope,
  scopeId: string,
  input: InkStrokeIn,
  now: number,
): InkStroke {
  const stroke: InkStroke = {
    id: randomUUID(),
    scope,
    scopeId,
    tool: input.tool,
    color: input.color,
    width: input.width,
    points: input.points,
    createdAt: now,
  }
  saveStrokeRow(stroke)
  return stroke
}

export function dropStroke(scope: InkScope, scopeId: string, strokeId: string): InkList {
  dropStrokeRow(scope, scopeId, strokeId)
  return { strokes: listStrokeRows(scope, scopeId) }
}
