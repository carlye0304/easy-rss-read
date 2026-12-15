import { z } from 'zod'
import { READ_SCOPE } from '@easy-rss/shared'
import type { ReadScope } from '@easy-rss/shared'
import { db } from '@/infra/db'

export interface ArticleBase {
  readonly id: string
  readonly remoteId: string
  readonly feedId: string
  readonly feedTitle: string
  readonly title: string
  readonly url: string
  readonly author: string
  readonly summary: string
  readonly words: number
  readonly pubAt: number
  readonly read: boolean
  readonly starred: boolean
}

export interface StoredArticle extends ArticleBase {
  readonly html: string
  readonly cleanOn: boolean
  readonly readPid: string | null
  readonly readRatio: number | null
  readonly readAt: number | null
  readonly dirty: boolean
}

export interface ArticleFilter {
  readonly feedId?: string
  readonly scope: ReadScope
  readonly q?: string
  readonly limit: number
}

export interface ArticlePage {
  readonly rows: ArticleBase[]
  readonly total: number
}

const BASE_COLS = `id, remote_id, feed_id, feed_title, title, url, author, summary, words, pub_at, read, starred`
const LIST_SQL = `SELECT ${BASE_COLS} FROM articles WHERE 1 = 1`
const COUNT_SQL = 'SELECT COUNT(*) AS total FROM articles WHERE 1 = 1'
const ORDER_SQL = ' ORDER BY pub_at DESC LIMIT @limit'
const FEED_SQL = ' AND feed_id = @feedId'
const QUERY_SQL = ' AND (title LIKE @q OR summary LIKE @q OR feed_title LIKE @q)'
const GET_SQL = `
SELECT ${BASE_COLS}, html, clean_on, read_pid, read_ratio, read_at, dirty
FROM articles WHERE id = ?`
const BY_IDS_SQL = `SELECT ${BASE_COLS} FROM articles WHERE id IN (SELECT value FROM json_each(?))`
const FEED_IDS_SQL = 'SELECT id FROM articles WHERE feed_id = ?'
const LIKE_MARK = '%'
const EMPTY_SQL = ''

const SCOPE_SQL: Readonly<Record<ReadScope, string>> = Object.freeze({
  [READ_SCOPE.UNREAD]: ' AND read = 0',
  [READ_SCOPE.ALL]: '',
  [READ_SCOPE.STARRED]: ' AND starred = 1',
})

const baseSchema = z.object({
  id: z.string(),
  remote_id: z.string(),
  feed_id: z.string(),
  feed_title: z.string(),
  title: z.string(),
  url: z.string(),
  author: z.string(),
  summary: z.string(),
  words: z.number(),
  pub_at: z.number(),
  read: z.number(),
  starred: z.number(),
})

const fullSchema = baseSchema.extend({
  html: z.string(),
  clean_on: z.number(),
  read_pid: z.string().nullable(),
  read_ratio: z.number().nullable(),
  read_at: z.number().nullable(),
  dirty: z.number(),
})

const totalSchema = z.object({ total: z.number() })
const idSchema = z.object({ id: z.string() })

type BaseRow = z.infer<typeof baseSchema>

export function listArticleRows(filter: ArticleFilter): ArticlePage {
  const where = _whereOf(filter)
  const params = {
    feedId: filter.feedId ?? EMPTY_SQL,
    q: `${LIKE_MARK}${filter.q ?? EMPTY_SQL}${LIKE_MARK}`,
    limit: filter.limit,
  }
  const rows = z.array(baseSchema).parse(db().prepare(`${LIST_SQL}${where}${ORDER_SQL}`).all(params))
  const total = totalSchema.parse(db().prepare(`${COUNT_SQL}${where}`).get(params)).total
  return { rows: rows.map((row) => _toBase(row)), total }
}

export function getArticleRow(id: string): StoredArticle | null {
  const parsed = fullSchema.safeParse(db().prepare(GET_SQL).get(id))
  if (!parsed.success) {
    return null
  }
  const row = parsed.data
  return {
    ..._toBase(row),
    html: row.html,
    cleanOn: row.clean_on === 1,
    readPid: row.read_pid,
    readRatio: row.read_ratio,
    readAt: row.read_at,
    dirty: row.dirty === 1,
  }
}

// 按 id 批量取文章基本信息（不含正文），找不到的 id 直接略过
export function readArticleRows(ids: string[]): ArticleBase[] {
  if (ids.length === 0) {
    return []
  }
  const rows = z.array(baseSchema).parse(db().prepare(BY_IDS_SQL).all(JSON.stringify(ids)))
  return rows.map((row) => _toBase(row))
}

export function feedArticleRows(feedId: string): string[] {
  return z
    .array(idSchema)
    .parse(db().prepare(FEED_IDS_SQL).all(feedId))
    .map((row) => row.id)
}

function _whereOf(filter: ArticleFilter): string {
  const feed = filter.feedId ? FEED_SQL : EMPTY_SQL
  const query = filter.q ? QUERY_SQL : EMPTY_SQL
  return `${feed}${SCOPE_SQL[filter.scope]}${query}`
}

function _toBase(row: BaseRow): ArticleBase {
  return {
    id: row.id,
    remoteId: row.remote_id,
    feedId: row.feed_id,
    feedTitle: row.feed_title,
    title: row.title,
    url: row.url,
    author: row.author,
    summary: row.summary,
    words: row.words,
    pubAt: row.pub_at,
    read: row.read === 1,
    starred: row.starred === 1,
  }
}
