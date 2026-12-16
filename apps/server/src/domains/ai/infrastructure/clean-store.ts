import { AI_ENGINE, paraSchema } from '@easy-rss/shared'
import type { AiEngine, Para } from '@easy-rss/shared'
import { z } from 'zod'
import { db } from '@/infra/db'

export interface CleanHit {
  paras: Para[]
  engine: AiEngine
}

export interface CleanSave {
  articleId: string
  key: string
  hit: CleanHit
  now: number
}

const CLEAN_KIND = 'clean'

const READ_SQL = 'SELECT data, engine FROM art_ai_cache WHERE article_id = ? AND kind = ? AND key = ?'

const SAVE_SQL = `INSERT INTO art_ai_cache (article_id, kind, key, data, engine, updated_at)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT(article_id, kind, key) DO UPDATE SET
  data = excluded.data, engine = excluded.engine, updated_at = excluded.updated_at`

const PRUNE_SQL = 'DELETE FROM art_ai_cache WHERE article_id = ? AND kind = ? AND key <> ?'

const rowSchema = z.object({
  data: z.string(),
  engine: z.nativeEnum(AI_ENGINE),
})

const parasSchema = z.array(paraSchema)

// key 是文章 HTML 的哈希：正文变了就不再命中旧的清洗结果
export function readCleanHit(articleId: string, key: string): CleanHit | null {
  const row = rowSchema.safeParse(db().prepare(READ_SQL).get(articleId, CLEAN_KIND, key))
  if (!row.success) {
    return null
  }
  const paras = _parseJson(row.data.data)
  return paras ? { paras, engine: row.data.engine } : null
}

export function saveClean(input: CleanSave): void {
  const conn = db()
  const data = JSON.stringify(input.hit.paras)
  conn.prepare(SAVE_SQL).run(input.articleId, CLEAN_KIND, input.key, data, input.hit.engine, input.now)
  conn.prepare(PRUNE_SQL).run(input.articleId, CLEAN_KIND, input.key)
}

function _parseJson(text: string): z.infer<typeof parasSchema> | null {
  try {
    const parsed = parasSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
