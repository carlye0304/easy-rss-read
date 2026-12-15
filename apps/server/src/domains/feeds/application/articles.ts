import { READ_SCOPE, RSS_MODE } from '@easy-rss/shared'
import type { ArtList, ArtPatch, ArtQuery, Article, Feed, FeedList, ReadPos } from '@easy-rss/shared'
import { activeAuth } from '@/domains/feeds/application/rss-config'
import { fallbackFeed, feedColor, readMinutes } from '@/domains/feeds/domain/article'
import { feedArticleRows, getArticleRow, listArticleRows, readArticleRows } from '@/domains/feeds/infrastructure/article-store'
import type { ArticleBase, StoredArticle } from '@/domains/feeds/infrastructure/article-store'
import { patchArticleRow, upsertArticles } from '@/domains/feeds/infrastructure/article-write'
import type { ArticleDraft } from '@/domains/feeds/infrastructure/article-write'
import { readSaved } from '@/domains/feeds/infrastructure/config-store'
import { listFeedRows, readCounts } from '@/domains/feeds/infrastructure/feed-store'
import { MARK_FIELD, markBasic } from '@/gateway/freshrss'
import type { MarkField } from '@/gateway/freshrss'
import { markGreader } from '@/gateway/greader'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'
import { log } from '@/infra/logger'

export interface ArticleFull {
  readonly article: Article
  readonly html: string
  readonly cleanOn: boolean
  readonly readPos: ReadPos | null
}

const LIST_LIMIT = 200

export function listFeeds(): FeedList {
  const counts = readCounts()
  const feeds = listFeedRows().map((feed): Feed => ({
    ...feed,
    unread: counts.unread.get(feed.id) ?? 0,
    color: feedColor(feed.id),
  }))
  return {
    feeds,
    unread: counts.unreadAll,
    starred: counts.starred,
    lastSync: readSaved()?.lastSync ?? null,
  }
}

export function listArticles(query: ArtQuery): ArtList {
  const page = listArticleRows({
    feedId: query.feedId,
    scope: query.scope ?? READ_SCOPE.ALL,
    q: query.q,
    limit: query.limit ? Number(query.limit) : LIST_LIMIT,
  })
  return { articles: page.rows.map((row) => toArticle(row)), total: page.total }
}

export function getArticle(id: string): ArticleFull {
  const row = _mustRow(id)
  return {
    article: toArticle(row),
    html: row.html,
    cleanOn: row.cleanOn,
    readPos: _readPos(row),
  }
}

// 批量取文章卡片信息（标题 / 来源 / 来源色），已不在库里的文章不返回
export function articleCards(ids: string[]): Article[] {
  return readArticleRows(ids).map((row) => toArticle(row))
}

// 某订阅源的全部文章 id（按卡组复习时用）
export function feedArticleIds(feedId: string): string[] {
  return feedArticleRows(feedId)
}

export function saveWebArt(draft: ArticleDraft, now: number): Article {
  upsertArticles([draft], now)
  return toArticle(_mustRow(draft.id))
}

export function patchArticle(id: string, patch: ArtPatch, now: number): Article {
  const row = _mustRow(id)
  const marks = _changedMarks(row, patch)
  patchArticleRow(id, {
    read: patch.read,
    starred: patch.starred,
    cleanOn: patch.cleanOn,
    readPid: patch.readPos?.pid,
    readRatio: patch.readPos?.ratio,
    readAt: patch.readPos ? now : undefined,
    dirty: marks.length > 0 ? true : undefined,
  })
  if (marks.length > 0) {
    void _pushMarks(row.remoteId || row.id, id, marks)
  }
  return toArticle(_mustRow(id))
}

export function toArticle(row: ArticleBase): Article {
  const feedTitle = fallbackFeed(row.feedTitle, row.author, row.url)
  const feedId = row.feedId || feedTitle
  return {
    id: row.id,
    feedId,
    feedTitle,
    title: row.title,
    url: row.url,
    author: row.author,
    summary: row.summary,
    pubAt: row.pubAt,
    read: row.read,
    starred: row.starred,
    readMins: readMinutes(row.words),
    color: feedColor(feedId),
  }
}

function _mustRow(id: string): StoredArticle {
  return getArticleRow(id) ?? fail(ERR_CODE.NOT_FOUND, 'Article not found', HTTP_STATUS.NOT_FOUND)
}

function _readPos(row: StoredArticle): ReadPos | null {
  if (!row.readPid) {
    return null
  }
  return { pid: row.readPid, ratio: row.readRatio ?? 0, at: row.readAt ?? 0 }
}

function _changedMarks(row: StoredArticle, patch: ArtPatch): { field: MarkField; on: boolean }[] {
  const marks: { field: MarkField; on: boolean }[] = []
  if (patch.read !== undefined && patch.read !== row.read) {
    marks.push({ field: MARK_FIELD.READ, on: patch.read })
  }
  if (patch.starred !== undefined && patch.starred !== row.starred) {
    marks.push({ field: MARK_FIELD.STARRED, on: patch.starred })
  }
  return marks
}

async function _pushMarks(remoteId: string, id: string, marks: { field: MarkField; on: boolean }[]): Promise<void> {
  const { auth, mode } = activeAuth()
  if (!auth.user) {
    return
  }
  try {
    const push = mode === RSS_MODE.GREADER ? markGreader : markBasic
    await Promise.all(marks.map(async (mark) => push(auth, { id: remoteId, ...mark })))
    patchArticleRow(id, { dirty: false })
  } catch (cause) {
    log.warn('rss_mark_failed', { id, detail: cause instanceof Error ? cause.message : '' })
  }
}
