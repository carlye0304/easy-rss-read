import { z } from 'zod'
import { db } from '@/infra/db'

export interface StoredFeed {
  readonly id: string
  readonly title: string
  readonly url: string
  readonly siteUrl: string
  readonly iconUrl: string
  readonly category: string
  readonly unread: number
}

export interface FeedCounts {
  readonly unread: Map<string, number>
  readonly unreadAll: number
  readonly starred: number
}

const LIST_SQL = `
SELECT id, title, url, site_url, icon_url, category, unread
FROM feeds ORDER BY sort ASC, title COLLATE NOCASE ASC`
const UPSERT_SQL = `
INSERT INTO feeds (id, title, url, site_url, icon_url, category, unread, sort)
VALUES (@id, @title, @url, @siteUrl, @iconUrl, @category, @unread, @sort)
ON CONFLICT(id) DO UPDATE SET
  title = excluded.title,
  url = CASE WHEN excluded.url = '' THEN feeds.url ELSE excluded.url END,
  site_url = excluded.site_url,
  icon_url = excluded.icon_url,
  category = excluded.category,
  unread = excluded.unread,
  sort = excluded.sort`
const UNREAD_SQL = `
SELECT feed_id, COUNT(*) AS total FROM articles WHERE read = 0 GROUP BY feed_id`
const STARRED_SQL = 'SELECT COUNT(*) AS total FROM articles WHERE starred = 1'

const rowSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  site_url: z.string(),
  icon_url: z.string(),
  category: z.string(),
  unread: z.number(),
})

const countSchema = z.object({ feed_id: z.string(), total: z.number() })
const totalSchema = z.object({ total: z.number() })

export function listFeedRows(): StoredFeed[] {
  return z.array(rowSchema).parse(db().prepare(LIST_SQL).all()).map((row): StoredFeed => ({
    id: row.id,
    title: row.title,
    url: row.url,
    siteUrl: row.site_url,
    iconUrl: row.icon_url,
    category: row.category,
    unread: row.unread,
  }))
}

export function saveFeeds(feeds: readonly StoredFeed[]): void {
  const stmt = db().prepare(UPSERT_SQL)
  for (const [sort, feed] of feeds.entries()) {
    stmt.run({ ...feed, sort })
  }
}

export function readCounts(): FeedCounts {
  const rows = z.array(countSchema).parse(db().prepare(UNREAD_SQL).all())
  const unread = new Map(rows.map((row) => [row.feed_id, row.total]))
  const starred = totalSchema.parse(db().prepare(STARRED_SQL).get()).total
  const unreadAll = rows.reduce((sum, row) => sum + row.total, 0)
  return { unread, unreadAll, starred }
}
