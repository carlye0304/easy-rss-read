import { z } from 'zod'
import { targetSchema } from '@easy-rss/shared'
import type { Card, CardTarget, SrsState } from '@easy-rss/shared'
import { SCOPE_SQL, scopeArgs } from '@/domains/cards/infrastructure/card-scope'
import type { CardScope } from '@/domains/cards/infrastructure/card-scope'
import { db } from '@/infra/db'

// 卡片入库形态：比对外的 Card 少一个按当前时间算出的 next
export type CardBody = Omit<Card, 'next'>

const ALL_ROWS = -1

const COLS = `id, article_id, pid, sid, text, trans, targets, title, feed_title, color,
  due_at, interval, ease, reps, lapses, stability, last_at, created_at`

const INSERT_SQL = `INSERT INTO cards (${COLS}) VALUES (
  @id, @articleId, @pid, @sid, @text, @trans, @targets, @title, @feedTitle, @color,
  @dueAt, @interval, @ease, @reps, @lapses, @stability, @lastAt, @createdAt)`
const TARGETS_SQL = 'UPDATE cards SET targets = ? WHERE id = ?'
const SRS_SQL = `UPDATE cards SET due_at = @dueAt, interval = @interval, ease = @ease,
  reps = @reps, lapses = @lapses, stability = @stability, last_at = @lastAt WHERE id = @id`
const DELETE_SQL = 'DELETE FROM cards WHERE id = ?'
const BY_ID_SQL = `SELECT ${COLS} FROM cards WHERE id = ?`
const BY_SENT_SQL = `SELECT ${COLS} FROM cards WHERE article_id = ? AND sid = ?`
const BY_ARTICLE_SQL = `SELECT ${COLS} FROM cards WHERE article_id = ? ORDER BY created_at, rowid`
const DUE_SQL = `SELECT ${COLS} FROM cards WHERE reps > 0 AND due_at <= @now AND ${SCOPE_SQL}
  ORDER BY due_at, rowid LIMIT @limit`
const FRESH_SQL = `SELECT ${COLS} FROM cards WHERE reps = 0 AND ${SCOPE_SQL}
  ORDER BY created_at, rowid LIMIT @limit`
const ALL_SQL = `SELECT ${COLS} FROM cards WHERE ${SCOPE_SQL} ORDER BY due_at, rowid LIMIT @limit`

const rowSchema = z.object({
  id: z.string(),
  article_id: z.string().nullable(),
  pid: z.string().nullable(),
  sid: z.string().nullable(),
  text: z.string(),
  trans: z.string(),
  targets: z.string(),
  title: z.string(),
  feed_title: z.string(),
  color: z.string(),
  due_at: z.number(),
  interval: z.number(),
  ease: z.number(),
  reps: z.number(),
  lapses: z.number(),
  stability: z.number(),
  last_at: z.number().nullable(),
  created_at: z.number(),
})

const rowList = z.array(rowSchema)
const targetList = z.array(targetSchema)

type CardRow = z.infer<typeof rowSchema>

export function insertCard(body: CardBody): void {
  db()
    .prepare(INSERT_SQL)
    .run({ ...body, ...body.srs, targets: JSON.stringify(body.targets) })
}

export function saveTargets(id: string, targets: CardTarget[]): void {
  db().prepare(TARGETS_SQL).run(JSON.stringify(targets), id)
}

export function saveSrs(id: string, srs: SrsState): void {
  db()
    .prepare(SRS_SQL)
    .run({ ...srs, id })
}

export function deleteCard(id: string): void {
  db().prepare(DELETE_SQL).run(id)
}

export function readCard(id: string): CardBody | null {
  return _maybe(rowSchema.optional().parse(db().prepare(BY_ID_SQL).get(id)))
}

export function readBySent(articleId: string, sid: string): CardBody | null {
  return _maybe(rowSchema.optional().parse(db().prepare(BY_SENT_SQL).get(articleId, sid)))
}

export function readByArticle(articleId: string): CardBody[] {
  return rowList.parse(db().prepare(BY_ARTICLE_SQL).all(articleId)).map(_toBody)
}

// 已学过且到期的卡，按到期时间升序
export function readDue(now: number, limit: number, scope: CardScope | null = null): CardBody[] {
  const args = { ...scopeArgs(scope), now, limit }
  return rowList.parse(db().prepare(DUE_SQL).all(args)).map(_toBody)
}

// 从未复习过的新卡，按制卡先后
export function readFresh(limit: number, scope: CardScope | null = null): CardBody[] {
  const args = { ...scopeArgs(scope), limit }
  return rowList.parse(db().prepare(FRESH_SQL).all(args)).map(_toBody)
}

export function readAll(limit: number = ALL_ROWS, scope: CardScope | null = null): CardBody[] {
  const args = { ...scopeArgs(scope), limit }
  return rowList.parse(db().prepare(ALL_SQL).all(args)).map(_toBody)
}

function _maybe(row: CardRow | undefined): CardBody | null {
  return row ? _toBody(row) : null
}

function _toBody(row: CardRow): CardBody {
  return {
    id: row.id,
    articleId: row.article_id,
    pid: row.pid,
    sid: row.sid,
    text: row.text,
    trans: row.trans,
    targets: targetList.parse(JSON.parse(row.targets)),
    title: row.title,
    feedTitle: row.feed_title,
    color: row.color,
    srs: {
      dueAt: row.due_at,
      interval: row.interval,
      ease: row.ease,
      reps: row.reps,
      lapses: row.lapses,
      stability: row.stability,
      lastAt: row.last_at,
    },
    createdAt: row.created_at,
  }
}
