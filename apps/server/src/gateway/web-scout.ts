import { z } from 'zod'
import { scoutDeepSeek } from '@/gateway/ds-scout'
import { log } from '@/infra/logger'

export interface ScoutDoc {
  readonly title: string
  readonly url: string
  readonly source: string
  readonly author: string
  readonly html: string
  readonly summary: string
  readonly isPrereq: boolean
}

const API_TIMEOUT_MS = 8000
const HTML_TIMEOUT_MS = 7000
const MAX_HTML_BYTES = 260_000
const MIN_BODY_LEN = 180
const SUMMARY_LEN = 220
const HN_HITS = 5
const WIKI_LIMIT = 2
const MIN_HN_POINTS = 35
const MAX_PARAS = 36
const UA_HEADER = 'EasyRSS/1.0 (+https://github.com/carlye0304/easy-rss-read)'
const ACCEPT_HTML = 'text/html,application/xhtml+xml'
const LANG_ZH = 'zh'
const LANG_EN = 'en'
const SRC_WIKI = 'Wikipedia'
const SRC_HN = 'HN'
const SRC_WEB = 'Web'
const SPACE = ' '
const NEWLINE = '\n'
const SCRIPT_RE = /<(script|style|noscript|svg|nav|footer|aside|header|form)[^>]*>[\s\S]*?<\/\1>/gi
const MAIN_RE = /<(?:article|main)\b[^>]*>([\s\S]*?)<\/(?:article|main)>/i
const BODY_RE = /<body\b[^>]*>([\s\S]*?)<\/body>/i
const PARA_RE = /<(?:h1|h2|h3|p|li|blockquote|pre)\b[^>]*>[\s\S]*?<\/(?:h1|h2|h3|p|li|blockquote|pre)>/gi
const TAG_RE = /<[^>]+>/g
const SPACE_RE = /\s+/g
const BAD_HOST_RE = /(?:youtube\.com|youtu\.be|twitter\.com|x\.com|reddit\.com|\.pdf(?:$|\?))/i
const CJK_RE = /[\u4e00-\u9fff]/

const hnSchema = z.object({
  hits: z.array(
    z.object({
      title: z.string().nullable().optional(),
      url: z.string().nullable().optional(),
      author: z.string().nullable().optional(),
      points: z.number().nullable().optional(),
    }),
  ),
})

const wikiListSchema = z.object({
  query: z.object({
    search: z.array(z.object({ title: z.string() })),
  }).optional(),
})

const wikiPageSchema = z.object({
  query: z.object({
    pages: z.record(
      z.string(),
      z.object({
        title: z.string().optional(),
        extract: z.string().optional(),
        fullurl: z.string().optional(),
      }),
    ),
  }).optional(),
})

// 优先调用 DeepSeek 官方检索/抓取工具，未配置密钥时回退到 Wikipedia + HN
export async function scoutWebDocs(query: string, limit: number): Promise<ScoutDoc[]> {
  const clean = query.trim()
  if (!clean || limit <= 0) {
    return []
  }
  const dsDocs = await scoutDeepSeek(clean, limit)
  if (dsDocs.length >= limit) {
    return dsDocs.slice(0, limit)
  }
  const [wikiDocs, hnDocs] = await Promise.all([
    _scoutWiki(clean, Math.min(WIKI_LIMIT, limit)),
    _scoutHn(clean, limit),
  ])
  return _dedupDocs([...dsDocs, ...wikiDocs, ...hnDocs], limit)
}

function _dedupDocs(docs: readonly ScoutDoc[], limit: number): ScoutDoc[] {
  const seen = new Set<string>()
  const merged: ScoutDoc[] = []
  for (const doc of docs) {
    const key = doc.url.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      merged.push(doc)
    }
    if (merged.length >= limit) {
      break
    }
  }
  return merged
}

async function _scoutWiki(query: string, limit: number): Promise<ScoutDoc[]> {
  const lang = CJK_RE.test(query) ? LANG_ZH : LANG_EN
  const api = `https://${lang}.wikipedia.org/w/api.php`
  try {
    const searchUrl = `${api}?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${String(limit)}&format=json&origin=*`
    const res = await fetch(searchUrl, {
      headers: { 'user-agent': UA_HEADER },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    if (!res.ok) {
      return []
    }
    const found = wikiListSchema.safeParse(await res.json())
    const titles = found.success ? (found.data.query?.search ?? []).map((item) => item.title) : []
    const docs = await Promise.all(titles.slice(0, limit).map((title) => _fetchWikiPage(api, title, lang)))
    return docs.filter((doc): doc is ScoutDoc => doc !== null)
  } catch (cause) {
    log.warn('wiki_scout_failed', { detail: String(cause) })
    return []
  }
}

async function _fetchWikiPage(api: string, title: string, lang: string): Promise<ScoutDoc | null> {
  try {
    const url = `${api}?action=query&prop=extracts|info&inprop=url&explaintext=0&exintro=0&exchars=9000&titles=${encodeURIComponent(title)}&format=json&origin=*`
    const res = await fetch(url, {
      headers: { 'user-agent': UA_HEADER },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    if (!res.ok) {
      return null
    }
    const parsed = wikiPageSchema.safeParse(await res.json())
    if (!parsed.success) {
      return null
    }
    return _toWikiDoc(parsed.data, title, lang)
  } catch {
    return null
  }
}

type WikiPageData = z.infer<typeof wikiPageSchema>

function _toWikiDoc(data: WikiPageData, fallbackTitle: string, lang: string): ScoutDoc | null {
  const page = _firstWikiPage(data)
  if (!page) {
    return null
  }
  const html = page.extract?.trim() ?? ''
  if (html.length < MIN_BODY_LEN) {
    return null
  }
  return {
    title: page.title ?? fallbackTitle,
    url: page.fullurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(fallbackTitle)}`,
    source: SRC_WIKI,
    author: SRC_WIKI,
    html,
    summary: _plainText(html).slice(0, SUMMARY_LEN),
    isPrereq: true,
  }
}

function _firstWikiPage(data: WikiPageData): NonNullable<WikiPageData['query']>['pages'][string] | undefined {
  const pages = data.query?.pages
  return pages ? Object.values(pages)[0] : undefined
}

async function _scoutHn(query: string, limit: number): Promise<ScoutDoc[]> {
  try {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${String(HN_HITS)}`
    const res = await fetch(url, {
      headers: { 'user-agent': UA_HEADER },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    if (!res.ok) {
      return []
    }
    const parsed = hnSchema.safeParse(await res.json())
    if (!parsed.success) {
      return []
    }
    const picks = parsed.data.hits
      .filter((hit) => Boolean(hit.title && hit.url) && !BAD_HOST_RE.test(hit.url ?? '') && (hit.points ?? 0) >= MIN_HN_POINTS)
      .slice(0, limit)
    const docs = await Promise.all(
      picks.map((hit) => _fetchArticle(hit.title ?? '', hit.url ?? '', hit.author ?? SRC_HN)),
    )
    return docs.filter((doc): doc is ScoutDoc => doc !== null)
  } catch (cause) {
    log.warn('hn_scout_failed', { detail: String(cause) })
    return []
  }
}

async function _fetchArticle(title: string, url: string, author: string): Promise<ScoutDoc | null> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA_HEADER, accept: ACCEPT_HTML },
      signal: AbortSignal.timeout(HTML_TIMEOUT_MS),
    })
    if (!res.ok) {
      return null
    }
    const raw = (await res.text()).slice(0, MAX_HTML_BYTES)
    const cleaned = _extractHtml(raw)
    const plain = _plainText(cleaned)
    if (plain.length < MIN_BODY_LEN) {
      return null
    }
    return {
      title: title.trim(),
      url,
      source: _hostOf(url),
      author,
      html: cleaned,
      summary: plain.slice(0, SUMMARY_LEN),
      isPrereq: false,
    }
  } catch {
    return null
  }
}

function _extractHtml(raw: string): string {
  const noNoise = raw.replace(SCRIPT_RE, '')
  const scope = MAIN_RE.exec(noNoise)?.[1] ?? BODY_RE.exec(noNoise)?.[1] ?? noNoise
  const blocks = scope.match(PARA_RE) ?? []
  return blocks.slice(0, MAX_PARAS).join(NEWLINE)
}

function _plainText(html: string): string {
  return html.replace(TAG_RE, SPACE).replace(SPACE_RE, SPACE).trim()
}

function _hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return SRC_WEB
  }
}
