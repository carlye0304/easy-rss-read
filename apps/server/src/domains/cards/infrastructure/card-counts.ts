import { z } from 'zod'
import type { SrsGrade } from '@easy-rss/shared'
import { db } from '@/infra/db'

export interface CountRange {
  now: number
  dayStart: number
  dayEnd: number
}

export interface CardCounts {
  dueReviews: number
  freshTotal: number
  total: number
  doneToday: number
  newToday: number
  nextDueAt: number | null
}

export interface LemmaQuery {
  lemma: string
  articleId: string | null
  sid: string | null
}

const REVIEW_SQL = 'INSERT INTO card_reviews (card_id, grade, at) VALUES (?, ?, ?)'
const DUE_COUNT_SQL = 'SELECT COUNT(*) AS n FROM cards WHERE reps > 0 AND due_at <= ?'
const FRESH_COUNT_SQL = 'SELECT COUNT(*) AS n FROM cards WHERE reps = 0'
const TOTAL_SQL = 'SELECT COUNT(*) AS n FROM cards'
const DONE_SQL = 'SELECT COUNT(*) AS n FROM card_reviews WHERE at >= ? AND at < ?'
// 当天第一次被复习的卡 = 当天新学的卡
const NEW_TODAY_SQL = `SELECT COUNT(*) AS n FROM (
  SELECT card_id, MIN(at) AS first FROM card_reviews GROUP BY card_id
) WHERE first >= ? AND first < ?`
const NEXT_DUE_SQL = 'SELECT MIN(due_at) AS n FROM cards WHERE reps > 0 AND due_at > ?'
// 优先同一句的卡（同文章同 sid），其次最早制作的卡
const LEMMA_SQL = `SELECT c.id AS id FROM cards c, json_each(c.targets) t
  WHERE lower(json_extract(t.value, '$.lemma')) = lower(@lemma)
  ORDER BY (c.article_id = @articleId AND c.sid = @sid) DESC, c.created_at, c.rowid
  LIMIT 1`

const countSchema = z.object({ n: z.number() })
const maybeSchema = z.object({ n: z.number().nullable() })
const idSchema = z.object({ id: z.string() })

export function addReview(cardId: string, grade: SrsGrade, at: number): void {
  db().prepare(REVIEW_SQL).run(cardId, grade, at)
}

export function readCounts(range: CountRange): CardCounts {
  const conn = db()
  const dayArgs = [range.dayStart, range.dayEnd]
  return {
    dueReviews: countSchema.parse(conn.prepare(DUE_COUNT_SQL).get(range.now)).n,
    freshTotal: countSchema.parse(conn.prepare(FRESH_COUNT_SQL).get()).n,
    total: countSchema.parse(conn.prepare(TOTAL_SQL).get()).n,
    doneToday: countSchema.parse(conn.prepare(DONE_SQL).get(dayArgs)).n,
    newToday: countSchema.parse(conn.prepare(NEW_TODAY_SQL).get(dayArgs)).n,
    nextDueAt: maybeSchema.parse(conn.prepare(NEXT_DUE_SQL).get(range.now)).n,
  }
}

export function findLemma(query: LemmaQuery): string | null {
  const row = db().prepare(LEMMA_SQL).get(query)
  return row === undefined ? null : idSchema.parse(row).id
}
