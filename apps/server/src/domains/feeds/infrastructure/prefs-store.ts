import { z } from 'zod'
import { CANVAS_STYLE, PREFS_BASE, prefsSchema } from '@easy-rss/shared'
import type { UserPrefs } from '@easy-rss/shared'
import { db } from '@/infra/db'

const GET_SQL = 'SELECT data FROM user_prefs WHERE id = 1'
const SAVE_SQL = `
INSERT INTO user_prefs (id, data, updated_at) VALUES (1, @data, @updatedAt)
ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`

const rowSchema = z.object({ data: z.string() })

export function readPrefsRow(): UserPrefs | null {
  const row = rowSchema.safeParse(db().prepare(GET_SQL).get())
  if (!row.success) {
    return null
  }
  try {
    const raw = z.record(z.string(), z.unknown()).safeParse(JSON.parse(row.data.data))
    if (!raw.success) {
      return null
    }
    const parsed = prefsSchema.safeParse({
      canvasStyle: CANVAS_STYLE.PAPER,
      readerWidth: PREFS_BASE.WIDTH_DEF,
      phraseChunk: true,
      ...raw.data,
    })
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function savePrefsRow(prefs: UserPrefs): void {
  db().prepare(SAVE_SQL).run({ data: JSON.stringify(prefs), updatedAt: prefs.updatedAt })
}
