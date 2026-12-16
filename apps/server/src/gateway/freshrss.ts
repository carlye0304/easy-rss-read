import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'
import { log } from '@/infra/logger'
import { mapBatches } from '@/util/pool'
import { resolveFeed } from '@/gateway/feed-match'
import { parseRss, parseSidebar, readCsrf } from '@/gateway/rss-parse'
import type { ParsedItem, RemoteFeed } from '@/gateway/rss-parse'

export type { RemoteFeed } from '@/gateway/rss-parse'

export interface RssAuth {
  readonly url: string
  readonly user: string
  readonly pass: string
  readonly apiPass: string
}

export interface RemoteItem extends ParsedItem {
  readonly feedId: string
  readonly feedTitle: string
  readonly read: boolean | null
  readonly starred: boolean | null
}

export interface RemoteSync {
  readonly feeds: RemoteFeed[]
  readonly items: RemoteItem[]
}

export const MARK_FIELD = Object.freeze({
  READ: 'read',
  STARRED: 'starred',
} as const)

export type MarkField = (typeof MARK_FIELD)[keyof typeof MARK_FIELD]

export interface RemoteMark {
  readonly id: string
  readonly field: MarkField
  readonly on: boolean
}

interface PageSession {
  readonly html: string
  readonly cookie: string
}

const PAGE_PATH = '/i/'
const MAIN_RSS_PATH = '/i/?a=rss'
const RSS_PATH = '/i/?a=rss&state=3'
const UNREAD_PATH = '/i/?a=rss&get=a&state=2&nb=500'
const STARRED_PATH = '/i/?a=rss&get=s&state=3&nb=300'
const MAIN_FEED_ID = 'main'
const MAIN_FEED_TITLE = 'FreshRSS'
const FEED_NB = 250
const BATCH_SIZE = 6
const TIMEOUT_MS = 20_000
const AUTH_STATUS = 401
const FORBID_STATUS = 403
const BASE64 = 'base64'
const POST = 'POST'
const FORM_TYPE = 'application/x-www-form-urlencoded'
const SLASH = '/'
const COOKIE_SEP = '; '
const ATTR_SEP = ';'
const ON_FLAG = '1'
const OFF_FLAG = '0'

const MARK_ACTION = Object.freeze({
  [MARK_FIELD.READ]: { path: '/i/?c=entry&a=read&ajax=1', flag: 'is_read' },
  [MARK_FIELD.STARRED]: { path: '/i/?c=entry&a=bookmark&ajax=1', flag: 'is_favorite' },
})

export function cleanBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  return trimmed.endsWith(SLASH) ? trimmed.slice(0, -1) : trimmed
}

export function toBasicAuth(user: string, pass: string): string {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString(BASE64)}`
}

export async function pullBasic(auth: RssAuth): Promise<RemoteSync> {
  const baseUrl = cleanBaseUrl(auth.url)
  const page = await _basicText(auth, PAGE_PATH)
  const parsed = parseSidebar(page, baseUrl)
  const feeds = parsed.length > 0 ? parsed : [_mainFeed(baseUrl)]
  const lists = parsed.length > 0
    ? await mapBatches(feeds, BATCH_SIZE, async (feed) => _feedItems(auth, feed))
    : [await _mainItems(auth)]
  const unreadList = await _tryRss(auth, UNREAD_PATH)
  const starList = await _tryRss(auth, STARRED_PATH)
  const known = _mergeExtra(lists.flat(), [...(unreadList ?? []), ...(starList ?? [])], feeds)
  const unreadIds = unreadList ? new Set(unreadList.map((item) => item.id)) : null
  const starIds = starList ? new Set(starList.map((item) => item.id)) : null
  const items = [...known.values()].map((item): RemoteItem => ({
    ...item,
    read: unreadIds ? !unreadIds.has(item.id) : null,
    starred: starIds ? starIds.has(item.id) : null,
  }))
  const finalFeeds = parsed.length === 0 && items.length === 0 ? [] : feeds
  return { feeds: finalFeeds, items }
}

export async function markBasic(auth: RssAuth, mark: RemoteMark): Promise<void> {
  const session = await _openSession(auth)
  const action = MARK_ACTION[mark.field]
  const query = new URLSearchParams({ id: mark.id, [action.flag]: mark.on ? ON_FLAG : OFF_FLAG })
  const headers: Record<string, string> = {
    Authorization: toBasicAuth(auth.user, auth.pass),
    'Content-Type': FORM_TYPE,
  }
  if (session.cookie) {
    headers.Cookie = session.cookie
  }
  const res = await fetch(`${cleanBaseUrl(auth.url)}${action.path}&${query.toString()}`, {
    method: POST,
    headers,
    body: new URLSearchParams({ _csrf: readCsrf(session.html) }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) {
    fail(ERR_CODE.UPSTREAM_FAIL, `FreshRSS mark failed: ${String(res.status)}`, HTTP_STATUS.UPSTREAM)
  }
}

function _mainFeed(baseUrl: string): RemoteFeed {
  return {
    id: MAIN_FEED_ID,
    title: MAIN_FEED_TITLE,
    url: `${baseUrl}${MAIN_RSS_PATH}`,
    siteUrl: baseUrl,
    iconUrl: '',
    category: '',
    unread: 0,
  }
}

async function _mainItems(auth: RssAuth): Promise<RemoteItem[]> {
  const items = await _tryRss(auth, MAIN_RSS_PATH)
  return (items ?? []).map((item): RemoteItem => ({
    ...item,
    feedId: MAIN_FEED_ID,
    feedTitle: MAIN_FEED_TITLE,
    read: null,
    starred: null,
  }))
}

function _mergeExtra(
  seed: readonly RemoteItem[],
  extra: readonly ParsedItem[],
  feeds: readonly RemoteFeed[],
): Map<string, RemoteItem> {
  const known = new Map(seed.map((item) => [item.id, item]))
  for (const item of extra) {
    if (!known.has(item.id)) {
      const ref = resolveFeed(item, feeds, seed)
      known.set(item.id, {
        ...item,
        feedId: ref.feedId,
        feedTitle: ref.feedTitle,
        read: null,
        starred: null,
      })
    }
  }
  return known
}

async function _feedItems(auth: RssAuth, feed: RemoteFeed): Promise<RemoteItem[]> {
  const items = await _tryRss(auth, `${RSS_PATH}&get=f_${feed.id}&nb=${String(FEED_NB)}`)
  return (items ?? []).map((item): RemoteItem => ({
    ...item,
    feedId: feed.id,
    feedTitle: feed.title,
    read: null,
    starred: null,
  }))
}

async function _tryRss(auth: RssAuth, path: string): Promise<ParsedItem[] | null> {
  try {
    return parseRss(await _basicText(auth, path))
  } catch (cause) {
    log.warn('freshrss_rss_failed', { path, detail: cause instanceof Error ? cause.message : '' })
    return null
  }
}

async function _openSession(auth: RssAuth): Promise<PageSession> {
  const res = await _basicFetch(auth, PAGE_PATH)
  const cookies = res.headers.getSetCookie()
    .map((raw) => raw.split(ATTR_SEP)[0]?.trim() ?? '')
    .filter(Boolean)
  return { html: await res.text(), cookie: cookies.join(COOKIE_SEP) }
}

async function _basicText(auth: RssAuth, path: string): Promise<string> {
  const res = await _basicFetch(auth, path)
  return res.text()
}

async function _basicFetch(auth: RssAuth, path: string): Promise<Response> {
  const res = await fetch(`${cleanBaseUrl(auth.url)}${path}`, {
    headers: { Authorization: toBasicAuth(auth.user, auth.pass) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (res.status === AUTH_STATUS || res.status === FORBID_STATUS) {
    fail(ERR_CODE.AUTH_FAIL, 'FreshRSS rejected the credentials', HTTP_STATUS.UPSTREAM)
  }
  if (!res.ok) {
    fail(ERR_CODE.UPSTREAM_FAIL, `FreshRSS returned ${String(res.status)}`, HTTP_STATUS.UPSTREAM)
  }
  return res
}
