import { z } from 'zod'
import { srsSchema } from '@easy-rss/shared'
import type { SrsGrade, SrsState } from '@easy-rss/shared'
import { SCOPE_SQL, scopeArgs } from '@/domains/cards/infrastructure/card-scope'
import type { CardScope } from '@/domains/cards/infrastructure/card-scope'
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

// 某张卡最近一条复习记录；prev = 评分前的调度状态（旧记录没有）
export interface LastReview {
  id: number
  prev: SrsState | null
}

export interface LemmaQuery {
  lemma: string
  articleId: string | null
  sid: string | null
}

const REVIEW_SQL = 'INSERT INTO card_reviews (card_id, grade, at, prev_srs) VALUES (?, ?, ?, ?)'
const LAST_SQL = `SELECT id, prev_srs FROM card_reviews WHERE card_id = ?
  ORDER BY at DESC, id DESC LIMIT 1`
const DROP_SQL = 'DELETE FROM card_reviews WHERE id = ?'
const DUE_COUNT_SQL = `SELECT COUNT(*) AS n FROM cards WHERE reps > 0 AND due_at <= @now AND ${SCOPE_SQL}`
const FRESH_COUNT_SQL = `SELECT COUNT(*) AS n FROM cards WHERE reps = 0 AND ${SCOPE_SQL}`
const TOTAL_SQL = `SELECT COUNT(*) AS n FROM cards WHERE ${SCOPE_SQL}`
const DONE_SQL = 'SELECT COUNT(*) AS n FROM card_reviews WHERE at >= ? AND at < ?'
// 当天第一次被复习的卡 = 当天新学的卡
const NEW_TODAY_SQL = `SELECT COUNT(*) AS n FROM (
  SELECT card_id, MIN(at) AS first FROM card_reviews GROUP BY card_id
) WHERE first >= ? AND first < ?`
const NEXT_DUE_SQL = `SELECT MIN(due_at) AS n FROM cards WHERE reps > 0 AND due_at > @now AND ${SCOPE_SQL}`
// 优先同一句的卡（同文章同 sid），其次最早制作的卡
const LEMMA_SQL = `SELECT c.id AS id FROM cards c, json_each(c.targets) t
  WHERE lower(json_extract(t.value, '$.lemma')) = lower(@lemma)
  ORDER BY (c.article_id = @articleId AND c.sid = @sid) DESC, c.created_at, c.rowid
  LIMIT 1`

const countSchema = z.object({ n: z.number() })
const maybeSchema = z.object({ n: z.number().nullable() })
const idSchema = z.object({ id: z.string() })
const lastSchema = z.object({ id: z.number(), prev_srs: z.string().nullable() })

export function addReview(cardId: string, grade: SrsGrade, at: number, prev: SrsState): void {
  db().prepare(REVIEW_SQL).run(cardId, grade, at, JSON.stringify(prev))
}

export function lastReview(cardId: string): LastReview | null {
  const row = lastSchema.optional().parse(db().prepare(LAST_SQL).get(cardId))
  if (!row) {
    return null
  }
  const prev = row.prev_srs === null ? null : srsSchema.safeParse(JSON.parse(row.prev_srs))
  return { id: row.id, prev: prev?.success ? prev.data : null }
}

export function dropReview(id: number): void {
  db().prepare(DROP_SQL).run(id)
}

// 到期数 / 新卡数 / 总数 / 下次到期按卡组范围算；今日完成与今日新学按全部卡算
export function readCounts(range: CountRange, scope: CardScope | null = null): CardCounts {
  const conn = db()
  const dayArgs = [range.dayStart, range.dayEnd]
  const args = { ...scopeArgs(scope), now: range.now }
  return {
    dueReviews: countSchema.parse(conn.prepare(DUE_COUNT_SQL).get(args)).n,
    freshTotal: countSchema.parse(conn.prepare(FRESH_COUNT_SQL).get(args)).n,
    total: countSchema.parse(conn.prepare(TOTAL_SQL).get(args)).n,
    doneToday: countSchema.parse(conn.prepare(DONE_SQL).get(dayArgs)).n,
    newToday: countSchema.parse(conn.prepare(NEW_TODAY_SQL).get(dayArgs)).n,
    nextDueAt: maybeSchema.parse(conn.prepare(NEXT_DUE_SQL).get(args)).n,
  }
}

export function findLemma(query: LemmaQuery): string | null {
  const row = db().prepare(LEMMA_SQL).get(query)
  return row === undefined ? null : idSchema.parse(row).id
}
