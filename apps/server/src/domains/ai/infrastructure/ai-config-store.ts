import { z } from 'zod'
import { db } from '@/infra/db'

export interface StoredAiSlot {
  readonly baseUrl: string
  readonly model: string
  readonly apiKey: string
}

export interface StoredAiConfig {
  readonly main: StoredAiSlot
  readonly tutor: StoredAiSlot
  readonly search: StoredAiSlot
  readonly worker: StoredAiSlot
}

const EMPTY_SLOT: StoredAiSlot = Object.freeze({ baseUrl: '', model: '', apiKey: '' })
const GET_SQL = 'SELECT data FROM ai_config WHERE id = 1'
const SAVE_SQL = `
INSERT INTO ai_config (id, data, updated_at) VALUES (1, @data, @updatedAt)
ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`

const slotSchema = z.object({
  baseUrl: z.string().default(''),
  model: z.string().default(''),
  apiKey: z.string().default(''),
})

const storedSchema = z.object({
  main: slotSchema.default(EMPTY_SLOT),
  tutor: slotSchema.default(EMPTY_SLOT),
  search: slotSchema.default(EMPTY_SLOT),
  worker: slotSchema.default(EMPTY_SLOT),
})

const rowSchema = z.object({ data: z.string() })

export function readStoredAi(): StoredAiConfig {
  const row = rowSchema.safeParse(db().prepare(GET_SQL).get())
  if (!row.success) {
    return _emptyConfig()
  }
  try {
    const parsed = storedSchema.safeParse(JSON.parse(row.data.data))
    return parsed.success ? parsed.data : _emptyConfig()
  } catch {
    return _emptyConfig()
  }
}

export function writeStoredAi(config: StoredAiConfig, now: number): void {
  db().prepare(SAVE_SQL).run({ data: JSON.stringify(config), updatedAt: now })
}

function _emptyConfig(): StoredAiConfig {
  return { main: EMPTY_SLOT, tutor: EMPTY_SLOT, search: EMPTY_SLOT, worker: EMPTY_SLOT }
}
