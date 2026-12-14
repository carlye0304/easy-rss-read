import { CONFIG_FROM, READ_SCOPE } from '@easy-rss/shared'
import type { Article, Feed, ReadScope, RssConfig, RssInput } from '@easy-rss/shared'
import {
  fetchArticles,
  fetchConfig,
  fetchFeeds,
  patchArticle,
  saveConfig,
  syncFeeds,
} from '@/api/feeds'
import { appStore, closePanel, openArticle, setPrefs } from '@/store/app-store'
import { createStore, useStore } from '@/store/core'

const WIDE_BREAK = 768

export interface FeedSnap {
  readonly feeds: readonly Feed[]
  readonly articles: readonly Article[]
  readonly unread: number
  readonly starred: number
  readonly query: string
  readonly loading: boolean
  readonly syncing: boolean
  readonly syncErr: boolean
  readonly config: RssConfig | null
  readonly saving: boolean
  readonly configErr: boolean
}

export const feedStore = createStore<FeedSnap>({
  feeds: [],
  articles: [],
  unread: 0,
  starred: 0,
  query: '',
  loading: true,
  syncing: false,
  syncErr: false,
  config: null,
  saving: false,
  configErr: false,
})

export function useFeeds(): FeedSnap {
  return useStore(feedStore)
}

export async function bootFeeds(): Promise<void> {
  await Promise.all([refreshLibrary(), loadConfig()])
  const { feeds, config } = feedStore.get()
  if (config?.from !== CONFIG_FROM.NONE && feeds.length === 0) {
    await runSync()
  }
  const snap = feedStore.get()
  if (
    snap.feeds.length > 0
    && snap.articles.length === 0
    && appStore.get().prefs.scope === READ_SCOPE.UNREAD
  ) {
    setScope(READ_SCOPE.ALL)
  }
}

export async function refreshLibrary(): Promise<void> {
  const { prefs, route } = appStore.get()
  feedStore.set({ loading: feedStore.get().articles.length === 0 })
  try {
    const [feedList, artList] = await Promise.all([
      fetchFeeds(),
      fetchArticles({
        scope: prefs.scope,
        feedId: prefs.feedId ?? undefined,
        q: feedStore.get().query.trim() || undefined,
      }),
    ])
    feedStore.set({
      feeds: feedList.feeds,
      unread: feedList.unread,
      starred: feedList.starred,
      articles: artList.articles,
      loading: false,
    })
    _pickInitial(route.articleId, prefs.articleId, artList.articles)
  } catch {
    feedStore.set({ loading: false, syncErr: true })
  }
}

export async function loadConfig(): Promise<void> {
  try {
    const config = await fetchConfig()
    feedStore.set({ config, syncErr: config.lastError !== '' })
  } catch {
    feedStore.set({ syncErr: true })
  }
}

export async function runSync(): Promise<void> {
  if (feedStore.get().syncing) {
    return
  }
  feedStore.set({ syncing: true, syncErr: false })
  try {
    const res = await syncFeeds()
    feedStore.set({ syncing: false, syncErr: !res.ok })
    await Promise.all([refreshLibrary(), loadConfig()])
  } catch {
    feedStore.set({ syncing: false, syncErr: true })
  }
}

export async function submitConfig(input: RssInput): Promise<boolean> {
  feedStore.set({ saving: true, configErr: false })
  try {
    const config = await saveConfig(input)
    const ok = config.lastError === ''
    feedStore.set({ config, saving: false, configErr: !ok, syncErr: !ok })
    if (ok) {
      closePanel()
      await refreshLibrary()
    }
    return ok
  } catch {
    feedStore.set({ saving: false, configErr: true })
    return false
  }
}

export function setScope(scope: ReadScope): void {
  setPrefs({ scope })
  void refreshLibrary()
}

export function setFeed(feedId: string | null): void {
  const current = appStore.get().prefs.feedId
  const next = current === feedId ? null : feedId
  setPrefs({ feedId: next })
  void refreshLibrary()
}

export function setQuery(query: string): void {
  feedStore.set({ query })
  void refreshLibrary()
}

export function syncArticleItem(updated: Article): void {
  const prev = feedStore.get().articles.find((item) => item.id === updated.id)
  const articles = feedStore.get().articles.map((item) => (
    item.id === updated.id ? updated : item
  ))
  const readDelta = _boolDelta(prev?.read, updated.read, true)
  const starDelta = _boolDelta(prev?.starred, updated.starred, false)
  const feeds = prev && readDelta !== 0
    ? feedStore.get().feeds.map((feed) => (
      feed.id === updated.feedId
        ? { ...feed, unread: Math.max(0, feed.unread + readDelta) }
        : feed
    ))
    : feedStore.get().feeds
  feedStore.set({
    articles,
    feeds,
    unread: Math.max(0, feedStore.get().unread + readDelta),
    starred: Math.max(0, feedStore.get().starred + starDelta),
  })
}

export async function toggleItemRead(article: Article): Promise<void> {
  const next = await patchArticle(article.id, { read: !article.read })
  syncArticleItem(next)
}

export async function toggleItemStar(article: Article): Promise<void> {
  const next = await patchArticle(article.id, { starred: !article.starred })
  syncArticleItem(next)
}

export function stepArticle(delta: number): void {
  const { articles } = feedStore.get()
  if (articles.length === 0) {
    return
  }
  const currentId = appStore.get().route.articleId
  const idx = articles.findIndex((item) => item.id === currentId)
  const nextIdx = idx < 0 ? 0 : Math.min(articles.length - 1, Math.max(0, idx + delta))
  const target = articles[nextIdx]
  if (target) {
    openArticle(target.id)
    setPrefs({ articleId: target.id })
  }
}

export function stepFeed(delta: number): void {
  const { feeds } = feedStore.get()
  if (feeds.length === 0) {
    return
  }
  const currentId = appStore.get().prefs.feedId
  if (!currentId) {
    const first = delta >= 0 ? feeds[0] : feeds[feeds.length - 1]
    setFeed(first?.id ?? null)
    return
  }
  const idx = feeds.findIndex((item) => item.id === currentId)
  const next = feeds[idx + delta]
  setFeed(next?.id ?? null)
}

function _pickInitial(
  routeId: string | null,
  prefId: string | null,
  list: readonly Article[],
): void {
  if (routeId) {
    return
  }
  const match = prefId ? list.find((item) => item.id === prefId) : undefined
  const first = match ?? list[0]
  if (first && window.innerWidth >= WIDE_BREAK) {
    openArticle(first.id)
  }
}

function _boolDelta(
  before: boolean | undefined,
  after: boolean,
  invert: boolean,
): number {
  if (before === undefined || before === after) {
    return 0
  }
  const dir = after ? 1 : -1
  return invert ? -dir : dir
}
