import { AI_ENGINE } from '@easy-rss/shared'
import type { AiEngine } from '@easy-rss/shared'
import { z } from 'zod'
import { db, withTx } from '@/infra/db'
import { hashText } from '@/util/hash'

export interface TransHit {
  trans: string
  engine: AiEngine
}

export interface TransRow {
  src: string
  trans: string
  engine: AiEngine
}

const READ_SQL = 'SELECT src, trans, engine FROM trans_cache WHERE hash IN (SELECT value FROM json_each(?))'

const SAVE_SQL = `INSERT INTO trans_cache (hash, src, trans, engine, updated_at) VALUES (?, ?, ?, ?, ?)
ON CONFLICT(hash) DO UPDATE SET
  src = excluded.src, trans = excluded.trans, engine = excluded.engine, updated_at = excluded.updated_at`

const rowSchema = z.object({
  src: z.string(),
  trans: z.string(),
  engine: z.nativeEnum(AI_ENGINE),
})

// 按原文哈希批量读译文；哈希可能撞车，所以再比对一次原文
export function readTrans(srcs: string[]): Map<string, TransHit> {
  const hits = new Map<string, TransHit>()
  if (srcs.length === 0) {
    return hits
  }
  const wanted = new Set(srcs)
  const rows = db().prepare(READ_SQL).all(JSON.stringify(srcs.map((src) => hashText(src))))
  for (const raw of rows) {
    const row = rowSchema.safeParse(raw)
    if (row.success && wanted.has(row.data.src)) {
      hits.set(row.data.src, { trans: row.data.trans, engine: row.data.engine })
    }
  }
  return hits
}

export function saveTrans(rows: TransRow[], now: number): void {
  if (rows.length === 0) {
    return
  }
  const stmt = db().prepare(SAVE_SQL)
  withTx(() => {
    for (const row of rows) {
      stmt.run(hashText(row.src), row.src, row.trans, row.engine, now)
    }
  })
}
