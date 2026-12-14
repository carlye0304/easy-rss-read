import {
  artDetailSchema,
  artListSchema,
  articleSchema,
  feedListSchema,
  rssConfigSchema,
  syncResSchema,
} from '@easy-rss/shared'
import type {
  ArtDetail,
  ArtList,
  ArtPatch,
  ArtQuery,
  Article,
  FeedList,
  RssConfig,
  RssInput,
  SyncRes,
} from '@easy-rss/shared'
import { HTTP, request, seg, withQuery } from '@/api/client'

const FEEDS_URL = '/api/feeds'
const SYNC_URL = '/api/feeds/sync'
const CONFIG_URL = '/api/feeds/config'
const ARTICLES_URL = '/api/articles'
const SYNC_TIMEOUT_MS = 90_000

export async function fetchFeeds(): Promise<FeedList> {
  return request(FEEDS_URL, feedListSchema)
}

export async function syncFeeds(): Promise<SyncRes> {
  return request(SYNC_URL, syncResSchema, {
    method: HTTP.POST,
    timeout: SYNC_TIMEOUT_MS,
  })
}

export async function fetchConfig(): Promise<RssConfig> {
  return request(CONFIG_URL, rssConfigSchema)
}

export async function saveConfig(input: RssInput): Promise<RssConfig> {
  return request(CONFIG_URL, rssConfigSchema, {
    method: HTTP.POST,
    body: input,
    timeout: SYNC_TIMEOUT_MS,
  })
}

export async function fetchArticles(query: ArtQuery): Promise<ArtList> {
  return request(withQuery(ARTICLES_URL, query), artListSchema)
}

export async function fetchArticle(id: string): Promise<ArtDetail> {
  return request(`${ARTICLES_URL}/${seg(id)}`, artDetailSchema)
}

export async function patchArticle(id: string, patch: ArtPatch): Promise<Article> {
  return request(`${ARTICLES_URL}/${seg(id)}`, articleSchema, {
    method: HTTP.PATCH,
    body: patch,
  })
}
