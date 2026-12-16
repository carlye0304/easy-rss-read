import { decodeEntities, decodeOnce, squash, unwrapCdata } from '@/util/html'

export interface ParsedItem {
  readonly id: string
  readonly title: string
  readonly url: string
  readonly author: string
  readonly source?: string
  readonly html: string
  readonly pubAt: number
}

export interface RemoteFeed {
  readonly id: string
  readonly title: string
  readonly url: string
  readonly siteUrl: string
  readonly iconUrl: string
  readonly category: string
  readonly unread: number
}

const ITEM_RE = /<item\b[^>]*>([\s\S]*?)<\/item>/gi
const TITLE_RE = /<title\b[^>]*>([\s\S]*?)<\/title>/i
const LINK_RE = /<link\b[^>]*>([\s\S]*?)<\/link>/i
const GUID_RE = /<guid\b[^>]*>([\s\S]*?)<\/guid>/i
const CREATOR_RE = /<(?:dc:creator|author)\b[^>]*>([\s\S]*?)<\/(?:dc:creator|author)>/i
const SOURCE_RE = /<source\b[^>]*>([\s\S]*?)<\/source>/i
const DESC_RE = /<(?:content:encoded|description)\b[^>]*>([\s\S]*?)<\/(?:content:encoded|description)>/i
const PUB_RE = /<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i
const CDATA_MARK = '<![CDATA['
const CAT_SPLIT_RE = /<li id="c_\d+"/i
const CAT_NAME_RE = /<span[^>]*class="title[^"]*"[^>]*>([\s\S]*?)<\/span>/i
const FEED_RE = /<li id="f_(?<id>\d+)"(?<attrs>[^>]*)>(?<body>[\s\S]*?)<\/li>/gi
const UNREAD_RE = /data-unread="(\d+)"/i
const FEED_NAME_RE = /<span class="title">([\s\S]*?)<\/span>/i
const ICON_RE = /<img[^>]*class="favicon"[^>]*src="([^"]*)"/i
const SITE_RE = /data-fweb="([^"]*)"/i
const CSRF_RE = /name="_csrf"\s+value="([^"]+)"|"csrf"\s*:\s*"([^"]+)"/i
const TAG_RE = /<[^>]*>/g
const PAGE_PATH = '/i/'
const SPACE = ' '

export function parseRss(xml: string): ParsedItem[] {
  return [...xml.matchAll(ITEM_RE)].map((match) => _parseItem(match[1] ?? ''))
}

export function parseSidebar(html: string, baseUrl: string): RemoteFeed[] {
  const chunks = html.split(CAT_SPLIT_RE).slice(1)
  if (chunks.length === 0) {
    return [...html.matchAll(FEED_RE)].map((match) => _parseFeed(match, '', baseUrl))
  }
  return chunks.flatMap((chunk) => {
    const category = _plain(CAT_NAME_RE.exec(chunk)?.[1] ?? '')
    return [...chunk.matchAll(FEED_RE)].map((match) => _parseFeed(match, category, baseUrl))
  })
}

export function readCsrf(html: string): string {
  const match = CSRF_RE.exec(html)
  return match?.[1] ?? match?.slice(1).find(Boolean) ?? ''
}

function _parseItem(block: string): ParsedItem {
  const url = _plain(_pick(block, LINK_RE))
  const guid = _plain(_pick(block, GUID_RE))
  const source = _plain(_pick(block, SOURCE_RE))
  return {
    id: guid || url,
    title: _plain(_pick(block, TITLE_RE)),
    url,
    author: _plain(_pick(block, CREATOR_RE)),
    source: source || undefined,
    html: _readHtml(_pick(block, DESC_RE)),
    pubAt: _readTime(_plain(_pick(block, PUB_RE))),
  }
}

function _parseFeed(match: RegExpMatchArray, category: string, baseUrl: string): RemoteFeed {
  const groups = match.groups ?? {}
  const body = groups.body ?? ''
  const icon = decodeEntities(_pick(body, ICON_RE))
  return {
    id: groups.id ?? '',
    title: _plain(_pick(body, FEED_NAME_RE)),
    url: '',
    siteUrl: decodeEntities(_pick(body, SITE_RE)),
    iconUrl: icon ? _absolute(icon, baseUrl) : '',
    category,
    unread: Number(_pick(groups.attrs ?? '', UNREAD_RE) || 0),
  }
}

function _pick(block: string, pattern: RegExp): string {
  return pattern.exec(block)?.[1] ?? ''
}

function _plain(text: string): string {
  return squash(decodeEntities(unwrapCdata(text).replace(TAG_RE, SPACE)))
}

function _readHtml(text: string): string {
  if (text.includes(CDATA_MARK)) {
    return unwrapCdata(text).trim()
  }
  return decodeOnce(text).trim()
}

function _readTime(text: string): number {
  if (!text) {
    return 0
  }
  const time = new Date(text).getTime()
  return Number.isFinite(time) ? time : 0
}

function _absolute(src: string, baseUrl: string): string {
  try {
    return new URL(src, `${baseUrl}${PAGE_PATH}`).toString()
  } catch {
    return ''
  }
}
