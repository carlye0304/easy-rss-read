import { z } from 'zod'
import { db, withTx } from '@/infra/db'

export interface ArticleDraft {
  readonly id: string
  readonly remoteId: string
  readonly feedId: string
  readonly feedTitle: string
  readonly title: string
  readonly url: string
  readonly author: string
  readonly html: string
  readonly summary: string
  readonly words: number
  readonly pubAt: number
  readonly read: boolean | null
  readonly starred: boolean | null
}

export interface ArticleFlags {
  readonly read?: boolean
  readonly starred?: boolean
  readonly cleanOn?: boolean
  readonly readPid?: string
  readonly readRatio?: number
  readonly readAt?: number
  readonly dirty?: boolean
}

const UPSERT_SQL = `
INSERT INTO articles (
  id, remote_id, feed_id, feed_title, title, url, author, html, summary, words, pub_at, read, starred, synced_at
) VALUES (
  @id, @remoteId, @feedId, @feedTitle, @title, @url, @author, @html, @summary, @words, @pubAt,
  @read, @starred, @now
)
ON CONFLICT(id) DO UPDATE SET
  remote_id = excluded.remote_id,
  feed_id = CASE WHEN excluded.feed_id = '' THEN articles.feed_id ELSE excluded.feed_id END,
  feed_title = CASE WHEN excluded.feed_title = '' THEN articles.feed_title ELSE excluded.feed_title END,
  title = excluded.title,
  url = excluded.url,
  author = excluded.author,
  html = CASE WHEN excluded.html = '' THEN articles.html ELSE excluded.html END,
  summary = CASE WHEN excluded.html = '' THEN articles.summary ELSE excluded.summary END,
  words = CASE WHEN excluded.html = '' THEN articles.words ELSE excluded.words END,
  pub_at = excluded.pub_at,
  read = CASE WHEN articles.dirty = 1 OR @readKnown = 0 THEN articles.read ELSE excluded.read END,
  starred = CASE WHEN articles.dirty = 1 OR @starKnown = 0 THEN articles.starred ELSE excluded.starred END,
  synced_at = excluded.synced_at`
const COUNT_SQL = 'SELECT COUNT(*) AS total FROM articles'
const PATCH_SQL = `
UPDATE articles SET
  read = COALESCE(@read, read),
  starred = COALESCE(@starred, starred),
  clean_on = COALESCE(@cleanOn, clean_on),
  read_pid = COALESCE(@readPid, read_pid),
  read_ratio = COALESCE(@readRatio, read_ratio),
  read_at = COALESCE(@readAt, read_at),
  dirty = COALESCE(@dirty, dirty)
WHERE id = @id`

const totalSchema = z.object({ total: z.number() })

export function upsertArticles(drafts: readonly ArticleDraft[], now: number): number {
  return withTx(() => {
    const before = _countAll()
    const stmt = db().prepare(UPSERT_SQL)
    for (const draft of drafts) {
      stmt.run({
        ...draft,
        read: _flag(draft.read),
        starred: _flag(draft.starred),
        readKnown: draft.read === null ? 0 : 1,
        starKnown: draft.starred === null ? 0 : 1,
        now,
      })
    }
    return _countAll() - before
  })
}

export function patchArticleRow(id: string, flags: ArticleFlags): boolean {
  const result = db().prepare(PATCH_SQL).run({
    id,
    read: _bit(flags.read),
    starred: _bit(flags.starred),
    cleanOn: _bit(flags.cleanOn),
    readPid: flags.readPid ?? null,
    readRatio: flags.readRatio ?? null,
    readAt: flags.readAt ?? null,
    dirty: _bit(flags.dirty),
  })
  return result.changes > 0
}

function _countAll(): number {
  return totalSchema.parse(db().prepare(COUNT_SQL).get()).total
}

function _flag(value: boolean | null): number {
  return value ? 1 : 0
}

function _bit(value: boolean | undefined): number | null {
  if (value === undefined) {
    return null
  }
  return value ? 1 : 0
}
