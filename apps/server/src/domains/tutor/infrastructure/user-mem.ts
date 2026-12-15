import { z } from 'zod'
import { db } from '@/infra/db'

export interface UserMem {
  readonly level: string
  readonly known: readonly string[]
  readonly prefs: readonly string[]
  readonly topics: readonly string[]
  readonly summary: string
  readonly updatedAt: number
}

const READ_SQL = 'SELECT level, known_json, prefs_json, topics_json, summary, updated_at FROM user_memory WHERE id = 1'
const SAVE_SQL = `
INSERT INTO user_memory (id, level, known_json, prefs_json, topics_json, summary, updated_at)
VALUES (1, @level, @known, @prefs, @topics, @summary, @updatedAt)
ON CONFLICT(id) DO UPDATE SET
  level = excluded.level,
  known_json = excluded.known_json,
  prefs_json = excluded.prefs_json,
  topics_json = excluded.topics_json,
  summary = excluded.summary,
  updated_at = excluded.updated_at`

const strListSchema = z.array(z.string())
const rowSchema = z.object({
  level: z.string(),
  known_json: z.string(),
  prefs_json: z.string(),
  topics_json: z.string(),
  summary: z.string(),
  updated_at: z.number().int(),
})

export function readUserMem(): UserMem {
  const parsed = rowSchema.safeParse(db().prepare(READ_SQL).get())
  if (!parsed.success) {
    return {
      level: '',
      known: [],
      prefs: [],
      topics: [],
      summary: '',
      updatedAt: 0,
    }
  }
  const row = parsed.data
  return {
    level: row.level,
    known: _parseList(row.known_json),
    prefs: _parseList(row.prefs_json),
    topics: _parseList(row.topics_json),
    summary: row.summary,
    updatedAt: row.updated_at,
  }
}

export function saveUserMem(mem: UserMem): void {
  db().prepare(SAVE_SQL).run({
    level: mem.level,
    known: JSON.stringify(mem.known),
    prefs: JSON.stringify(mem.prefs),
    topics: JSON.stringify(mem.topics),
    summary: mem.summary,
    updatedAt: mem.updatedAt,
  })
}

function _parseList(raw: string): string[] {
  try {
    const parsed = strListSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}
