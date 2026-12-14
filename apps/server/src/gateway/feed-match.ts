import type { ParsedItem, RemoteFeed } from '@/gateway/rss-parse'
import { hashText } from '@/util/hash'

export interface FeedRef {
  readonly feedId: string
  readonly feedTitle: string
}

export interface SeedHint {
  readonly feedId: string
  readonly feedTitle: string
  readonly url: string
  readonly author: string
}

interface FeedIndex {
  readonly feeds: readonly RemoteFeed[]
  readonly byHost: ReadonlyMap<string, FeedRef>
  readonly byAuthor: ReadonlyMap<string, FeedRef>
}

const WWW_PREFIX = 'www.'
const DEFAULT_TITLE = 'FreshRSS'
const EXT_PREFIX = 'ext-'
const BRACKET_RE = /^\[([^\]]{2,48})\]/
const MIN_MATCH_LEN = 2

export function hostLabel(rawUrl: string): string {
  if (!rawUrl) {
    return ''
  }
  try {
    const host = new URL(rawUrl).hostname.toLowerCase()
    return host.startsWith(WWW_PREFIX) ? host.slice(WWW_PREFIX.length) : host
  } catch {
    return ''
  }
}

export function resolveFeed(
  item: ParsedItem,
  feeds: readonly RemoteFeed[],
  seed: readonly SeedHint[],
): FeedRef {
  const index = _buildIndex(feeds, seed)
  return _matchItem(item, index)
}

function _matchItem(item: ParsedItem, index: FeedIndex): FeedRef {
  const tag = _bracketTag(item.title)
  return _byTitle(index.feeds, item.source ?? '')
    ?? _byTitle(index.feeds, tag)
    ?? _bySeedIndex(item, index)
    ?? _fallbackRef(item, tag)
}

function _bySeedIndex(item: ParsedItem, index: FeedIndex): FeedRef | null {
  const host = hostLabel(item.url)
  const fromHost = host ? index.byHost.get(host) : undefined
  if (fromHost) {
    return fromHost
  }
  const authorKey = item.author.trim().toLowerCase()
  return (authorKey ? index.byAuthor.get(authorKey) : undefined)
    ?? _byTitle(index.feeds, item.author)
}

function _fallbackRef(item: ParsedItem, tag: string): FeedRef {
  const fallback = item.source || tag || item.author || hostLabel(item.url) || DEFAULT_TITLE
  return {
    feedId: `${EXT_PREFIX}${hashText(fallback.toLowerCase())}`,
    feedTitle: fallback,
  }
}

function _buildIndex(feeds: readonly RemoteFeed[], seed: readonly SeedHint[]): FeedIndex {
  const hostPairs: [string, FeedRef][] = []
  for (const feed of feeds) {
    const ref: FeedRef = { feedId: feed.id, feedTitle: feed.title }
    hostPairs.push([hostLabel(feed.siteUrl), ref], [hostLabel(feed.url), ref])
  }
  const authorPairs: [string, FeedRef][] = []
  for (const row of seed) {
    if (!row.feedId || !row.feedTitle) {
      continue
    }
    const ref: FeedRef = { feedId: row.feedId, feedTitle: row.feedTitle }
    hostPairs.push([hostLabel(row.url), ref])
    authorPairs.push([row.author.trim().toLowerCase(), ref])
  }
  return {
    feeds,
    byHost: _uniqueMap(hostPairs),
    byAuthor: _uniqueMap(authorPairs),
  }
}

function _uniqueMap(pairs: readonly [string, FeedRef][]): Map<string, FeedRef> {
  const map = new Map<string, FeedRef>()
  const conflicted = new Set<string>()
  for (const [key, ref] of pairs) {
    if (!key || conflicted.has(key)) {
      continue
    }
    const prev = map.get(key)
    if (prev && prev.feedId !== ref.feedId) {
      map.delete(key)
      conflicted.add(key)
      continue
    }
    map.set(key, ref)
  }
  return map
}

function _byTitle(feeds: readonly RemoteFeed[], raw: string): FeedRef | null {
  const needle = raw.trim().toLowerCase()
  if (needle.length < MIN_MATCH_LEN) {
    return null
  }
  const exact = feeds.find((feed) => feed.title.trim().toLowerCase() === needle)
  if (exact) {
    return { feedId: exact.id, feedTitle: exact.title }
  }
  const hits = feeds.filter((feed) => {
    const title = feed.title.trim().toLowerCase()
    return title.length >= MIN_MATCH_LEN && (title.includes(needle) || needle.includes(title))
  })
  return hits.length === 1 && hits[0] ? { feedId: hits[0].id, feedTitle: hits[0].title } : null
}

function _bracketTag(title: string): string {
  return BRACKET_RE.exec(title.trim())?.[1]?.trim() ?? ''
}
