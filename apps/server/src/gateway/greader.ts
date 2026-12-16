import { z } from 'zod'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'
import { MARK_FIELD, cleanBaseUrl } from '@/gateway/freshrss'
import type { RemoteFeed, RemoteItem, RemoteMark, RemoteSync, RssAuth } from '@/gateway/freshrss'

const API_PATH = '/api/greader.php'
const LOGIN_PATH = '/accounts/ClientLogin'
const READER_PATH = '/reader/api/0'
const SUBS_PATH = '/subscription/list?output=json'
const COUNT_PATH = '/unread-count?output=json'
const STREAM_PATH = '/stream/contents/reading-list?output=json&n=300'
const STARRED_PATH = '/stream/contents/user/-/state/com.google/starred?output=json&n=200'
const TOKEN_PATH = '/token'
const EDIT_PATH = '/edit-tag'
const READ_TAG = 'user/-/state/com.google/read'
const STAR_TAG = 'user/-/state/com.google/starred'
const FEED_PREFIX = 'feed/'
const ITEM_PREFIX = 'tag:google.com,2005:reader/item/'
const HEX_WIDTH = 16
const HEX_RADIX = 16
const HEX_MARK = '0x'
const ZERO = '0'
const AUTH_RE = /Auth=(\S+)/
const TIMEOUT_MS = 20_000
const MS_PER_SEC = 1000
const POST = 'POST'
const FORM_TYPE = 'application/x-www-form-urlencoded'
const ADD_KEY = 'a'
const DROP_KEY = 'r'

const linkSchema = z.object({ href: z.string() })

const subsSchema = z.object({
  subscriptions: z.array(z.object({
    id: z.string(),
    title: z.string().default(''),
    url: z.string().default(''),
    htmlUrl: z.string().default(''),
    iconUrl: z.string().default(''),
    categories: z.array(z.object({ label: z.string().default('') })).default([]),
  })),
})

const countSchema = z.object({
  unreadcounts: z.array(z.object({ id: z.string(), count: z.number() })).default([]),
})

const itemSchema = z.object({
  id: z.string(),
  title: z.string().default(''),
  published: z.number().default(0),
  author: z.string().default(''),
  canonical: z.array(linkSchema).default([]),
  alternate: z.array(linkSchema).default([]),
  categories: z.array(z.string()).default([]),
  origin: z.object({ streamId: z.string().default(''), title: z.string().default('') }).default({}),
  summary: z.object({ content: z.string().default('') }).default({}),
  content: z.object({ content: z.string().default('') }).default({}),
})

type WireItem = z.infer<typeof itemSchema>

const streamSchema = z.object({ items: z.array(itemSchema).default([]) })

export async function pullGreader(auth: RssAuth): Promise<RemoteSync> {
  const token = await _login(auth)
  const [subs, counts, stream, starred] = await Promise.all([
    _getJson(auth, token, SUBS_PATH, subsSchema),
    _getJson(auth, token, COUNT_PATH, countSchema),
    _getJson(auth, token, STREAM_PATH, streamSchema),
    _getJson(auth, token, STARRED_PATH, streamSchema),
  ])
  const unread = new Map(counts.unreadcounts.map((row) => [row.id, row.count]))
  const feeds = subs.subscriptions.map((sub): RemoteFeed => ({
    id: sub.id.replace(FEED_PREFIX, ''),
    title: sub.title,
    url: sub.url,
    siteUrl: sub.htmlUrl,
    iconUrl: sub.iconUrl,
    category: sub.categories[0]?.label ?? '',
    unread: unread.get(sub.id) ?? 0,
  }))
  const items = new Map<string, RemoteItem>()
  for (const wire of [...stream.items, ...starred.items]) {
    const item = _toItem(wire)
    items.set(item.id, item)
  }
  return { feeds, items: [...items.values()] }
}

export async function markGreader(auth: RssAuth, mark: RemoteMark): Promise<void> {
  const token = await _login(auth)
  const editToken = (await _getText(auth, token, TOKEN_PATH)).trim()
  const tag = mark.field === MARK_FIELD.READ ? READ_TAG : STAR_TAG
  const body = new URLSearchParams({
    i: `${ITEM_PREFIX}${_toHex(mark.id)}`,
    [mark.on ? ADD_KEY : DROP_KEY]: tag,
    T: editToken,
  })
  const res = await fetch(`${_apiBase(auth)}${READER_PATH}${EDIT_PATH}`, {
    method: POST,
    headers: { Authorization: `GoogleLogin auth=${token}`, 'Content-Type': FORM_TYPE },
    body: body.toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) {
    fail(ERR_CODE.UPSTREAM_FAIL, `GReader edit-tag failed: ${String(res.status)}`, HTTP_STATUS.UPSTREAM)
  }
}

async function _login(auth: RssAuth): Promise<string> {
  const res = await fetch(`${_apiBase(auth)}${LOGIN_PATH}`, {
    method: POST,
    headers: { 'Content-Type': FORM_TYPE },
    body: new URLSearchParams({ Email: auth.user, Passwd: auth.apiPass }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await res.text()
  const token = AUTH_RE.exec(text)?.[1]
  if (!res.ok || !token) {
    fail(ERR_CODE.AUTH_FAIL, 'FreshRSS API password rejected', HTTP_STATUS.UPSTREAM)
  }
  return token
}

async function _getText(auth: RssAuth, token: string, path: string): Promise<string> {
  const res = await fetch(`${_apiBase(auth)}${READER_PATH}${path}`, {
    headers: { Authorization: `GoogleLogin auth=${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) {
    fail(ERR_CODE.UPSTREAM_FAIL, `GReader returned ${String(res.status)}`, HTTP_STATUS.UPSTREAM)
  }
  return res.text()
}

async function _getJson<S extends z.ZodTypeAny>(
  auth: RssAuth,
  token: string,
  path: string,
  schema: S,
): Promise<z.infer<S>> {
  const text = await _getText(auth, token, path)
  const raw: unknown = JSON.parse(text)
  return schema.parse(raw)
}

function _toItem(wire: WireItem): RemoteItem {
  const tags = new Set(wire.categories)
  return {
    id: _itemId(wire.id),
    feedId: wire.origin.streamId.replace(FEED_PREFIX, ''),
    feedTitle: wire.origin.title,
    title: wire.title,
    url: wire.canonical[0]?.href ?? wire.alternate[0]?.href ?? '',
    author: wire.author,
    html: wire.content.content || wire.summary.content,
    pubAt: wire.published * MS_PER_SEC,
    read: tags.has(READ_TAG),
    starred: tags.has(STAR_TAG),
  }
}

function _toHex(id: string): string {
  try {
    return BigInt(id).toString(HEX_RADIX).padStart(HEX_WIDTH, ZERO)
  } catch {
    return id
  }
}

function _apiBase(auth: RssAuth): string {
  return `${cleanBaseUrl(auth.url)}${API_PATH}`
}

function _itemId(wireId: string): string {
  const hex = wireId.startsWith(ITEM_PREFIX) ? wireId.slice(ITEM_PREFIX.length) : wireId
  try {
    return BigInt(`${HEX_MARK}${hex}`).toString()
  } catch {
    return wireId
  }
}
