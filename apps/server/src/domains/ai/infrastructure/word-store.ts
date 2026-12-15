import { AI_ENGINE } from '@easy-rss/shared'
import type { AiEngine } from '@easy-rss/shared'
import { z } from 'zod'
import { db } from '@/infra/db'

export interface WordRow {
  lemma: string
  ipa: string
  pos: string
  meaning: string
  audio: string
  engine: AiEngine
}

const READ_SQL = 'SELECT lemma, ipa, pos, meaning, audio, engine FROM word_cache WHERE key = ?'

const SAVE_SQL = `INSERT INTO word_cache (key, lemma, ipa, pos, meaning, audio, engine, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(key) DO UPDATE SET
  lemma = excluded.lemma, ipa = excluded.ipa, pos = excluded.pos, meaning = excluded.meaning,
  audio = excluded.audio, engine = excluded.engine, updated_at = excluded.updated_at`

const BUMP_SQL = `INSERT INTO word_looks (lemma, looks, last_at) VALUES (?, 1, ?)
ON CONFLICT(lemma) DO UPDATE SET looks = looks + 1, last_at = excluded.last_at
RETURNING looks`

const LOOKS_SQL = 'SELECT lemma, looks FROM word_looks WHERE looks >= 1 AND lemma IN (SELECT value FROM json_each(?))'
const RECENT_SQL = 'SELECT lemma FROM word_looks ORDER BY last_at DESC LIMIT ?'
const lemmaSchema = z.object({ lemma: z.string() })

const wordSchema = z.object({
  lemma: z.string(),
  ipa: z.string(),
  pos: z.string(),
  meaning: z.string(),
  audio: z.string(),
  engine: z.nativeEnum(AI_ENGINE),
})

const looksSchema = z.object({
  lemma: z.string(),
  looks: z.number().int(),
})

const bumpSchema = z.object({ looks: z.number().int() })

export function readWord(lemma: string): WordRow | null {
  const row = wordSchema.safeParse(db().prepare(READ_SQL).get(lemma))
  return row.success ? row.data : null
}

export function saveWord(row: WordRow, now: number, key = row.lemma): void {
  db().prepare(SAVE_SQL).run(key, row.lemma, row.ipa, row.pos, row.meaning, row.audio, row.engine, now)
}

export function bumpLooks(lemma: string, now: number): number {
  const row = bumpSchema.safeParse(db().prepare(BUMP_SQL).get(lemma, now))
  return row.success ? row.data.looks : 1
}

export function selectLooks(lemmas: string[]): Map<string, number> {
  const looks = new Map<string, number>()
  if (lemmas.length === 0) {
    return looks
  }
  for (const raw of db().prepare(LOOKS_SQL).all(JSON.stringify(lemmas))) {
    const row = looksSchema.safeParse(raw)
    if (row.success) {
      looks.set(row.data.lemma, row.data.looks)
    }
  }
  return looks
}

export function recentLooked(limit: number): string[] {
  return z
    .array(lemmaSchema)
    .parse(db().prepare(RECENT_SQL).all(limit))
    .map((row) => row.lemma)
}
