import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import type { Database as SqliteDb } from 'better-sqlite3'
import { readEnv } from '@/config/env'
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
  return client
}

export function withTx<T>(work: () => T): T {
  const run = db().transaction(work)
  return run()
}

export function closeDb(): void {
  if (!activeDb) {
    return
  }
  activeDb.close()
  activeDb = null
}
