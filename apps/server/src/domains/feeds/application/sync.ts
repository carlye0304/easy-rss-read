import { RSS_MODE } from '@easy-rss/shared'
import type { RssMode, SyncRes } from '@easy-rss/shared'
import { activeAuth, storeConfig } from '@/domains/feeds/application/rss-config'
import { articleKey, countWords, fallbackFeed, summaryOf } from '@/domains/feeds/domain/article'
import { writeStatus } from '@/domains/feeds/infrastructure/config-store'
import type { ConfigInput } from '@/domains/feeds/infrastructure/config-store'
import { saveFeeds } from '@/domains/feeds/infrastructure/feed-store'
import { upsertArticles } from '@/domains/feeds/infrastructure/article-write'
import type { ArticleDraft } from '@/domains/feeds/infrastructure/article-write'
import { pullBasic } from '@/gateway/freshrss'
import type { RemoteItem, RemoteSync } from '@/gateway/freshrss'
import { pullGreader } from '@/gateway/greader'
import { log } from '@/infra/logger'
import { squash, stripTags } from '@/util/html'

const NOT_SET_MSG = 'FreshRSS is not configured'

interface SyncBase {
  readonly ok: boolean
  readonly mode: RssMode
  readonly now: number
  readonly error: string
}

let running: Promise<SyncRes> | null = null

export async function syncFeeds(now: number): Promise<SyncRes> {
  if (running) {
    return running
  }
  running = _runSync(now)
  try {
    return await running
  } finally {
    running = null
  }
}

export async function connectRss(input: ConfigInput, now: number): Promise<SyncRes> {
  storeConfig(input)
  return syncFeeds(now)
}

async function _runSync(now: number): Promise<SyncRes> {
  const { auth, mode } = activeAuth()
  if (!auth.user) {
    writeStatus(null, NOT_SET_MSG)
    return _result({ ok: false, mode, now, error: NOT_SET_MSG })
  }
  try {
    const remote: RemoteSync = mode === RSS_MODE.GREADER ? await pullGreader(auth) : await pullBasic(auth)
    saveFeeds(remote.feeds)
    const added = upsertArticles(remote.items.map((item) => _toDraft(item)), now)
    writeStatus(now, '')
    log.info('rss_synced', { mode, feeds: remote.feeds.length, items: remote.items.length, added })
    return {
      ..._result({ ok: true, mode, now, error: '' }),
      feeds: remote.feeds.length,
      added,
    }
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause)
    log.warn('rss_sync_failed', { mode, detail: error })
    writeStatus(null, error)
    return _result({ ok: false, mode, now, error })
  }
}

function _result(base: SyncBase): SyncRes {
  return {
    ok: base.ok,
    mode: base.mode,
    feeds: 0,
    added: 0,
    at: base.now,
    error: base.error,
  }
}

function _toDraft(item: RemoteItem): ArticleDraft {
  const text = squash(stripTags(item.html))
  const feedTitle = fallbackFeed(item.feedTitle, item.author, item.url)
  return {
    id: articleKey(item.id, item.url),
    remoteId: item.id,
    feedId: item.feedId || feedTitle,
    feedTitle,
    title: item.title,
    url: item.url,
    author: item.author,
    html: item.html,
    summary: summaryOf(text),
    words: countWords(text),
    pubAt: item.pubAt,
    read: item.read,
    starred: item.starred,
  }
}
