import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import type { Database as SqliteDb } from 'better-sqlite3'
import { z } from 'zod'
import { readEnv, setAiOverride } from '@/config/env'
import type { AiOverride } from '@/config/env'
import { migrateDb } from '@/infra/migrate'
import { SCHEMA_SQL } from '@/infra/schema'

const MEMORY_DB = ':memory:'
const PRAGMA_WAL = 'journal_mode = WAL'
const PRAGMA_FK = 'foreign_keys = ON'

let activeDb: SqliteDb | null = null

export function db(): SqliteDb {
  if (activeDb) {
    return activeDb
  }
  const { dbPath } = readEnv()
  if (dbPath !== MEMORY_DB) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }
  const client = new Database(dbPath)
  client.pragma(PRAGMA_WAL)
  client.pragma(PRAGMA_FK)
  client.exec(SCHEMA_SQL)
  migrateDb(client)
  activeDb = client
  _hydrateAi(client)
  return client
}

export function withTx<T>(work: () => T): T {
  const run = db().transaction(work)
  return run()
}

export function closeDb(): void {
  setAiOverride(null)
  if (!activeDb) {
    return
  }
  activeDb.close()
  activeDb = null
}

const AI_ROW_SQL = 'SELECT data FROM ai_config WHERE id = 1'
const rawSlotSchema = z.object({
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  apiKey: z.string().optional(),
})
const aiStoreSchema = z.object({
  main: rawSlotSchema.optional(),
  tutor: rawSlotSchema.optional(),
  search: rawSlotSchema.optional(),
  worker: rawSlotSchema.optional(),
})
const rowDataSchema = z.object({ data: z.string() })

type RawAiStore = z.infer<typeof aiStoreSchema>

function _hydrateAi(client: SqliteDb): void {
  const row = rowDataSchema.safeParse(client.prepare(AI_ROW_SQL).get())
  if (!row.success) {
    return
  }
  try {
    const parsed = aiStoreSchema.safeParse(JSON.parse(row.data.data))
    if (parsed.success) {
      setAiOverride(_toOverride(parsed.data))
    }
  } catch {
    setAiOverride(null)
  }
}

function _toOverride(store: RawAiStore): AiOverride {
  const main = store.main ?? {}
  const tutor = store.tutor ?? {}
  const search = store.search ?? {}
  const worker = store.worker ?? {}
  return {
    aiBase: main.baseUrl,
    aiKey: main.apiKey,
    aiModel: main.model,
    tutorBase: tutor.baseUrl,
    tutorKey: tutor.apiKey,
    tutorModel: tutor.model,
    searchBase: search.baseUrl,
    searchKey: search.apiKey,
    workerBase: worker.baseUrl,
    workerKey: worker.apiKey,
    workerModel: worker.model,
  }
}
