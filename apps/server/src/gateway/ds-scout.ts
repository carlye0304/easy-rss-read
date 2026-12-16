import { z } from 'zod'
import { readEnv } from '@/config/env'
import { log } from '@/infra/logger'

export interface DsDoc {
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
const MIN_BODY_LEN = 180
const SUMMARY_LEN = 220
const MAX_PARAS = 36
const SEARCH_PATH = '/v1/tools/search'
const FETCH_PATH = '/v1/tools/fetch'
const TAIL_SLASH_RE = /\/+$/
const JSON_TYPE = 'application/json'
const POST_METHOD = 'POST'
const MD_HEAD_RE = /^#{1,3}\s+(.+)$/
const BLANK_RE = /\n{2,}/
const TAG_RE = /<[^>]+>/g
const SPACE_RE = /\s+/g
const BAD_HOST_RE = /(?:youtube\.com|youtu\.be|twitter\.com|x\.com|reddit\.com|\.pdf(?:$|\?))/i
const SPACE = ' '
const NEWLINE = '\n'
const SRC_WEB = 'Web'
const ESC_AMP = '&amp;'
const ESC_LT = '&lt;'
const ESC_GT = '&gt;'

const dsHitSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().optional(),
      url: z.string().optional(),
      snippet: z.string().optional(),
    }),
  ).default([]),
})

const dsPageSchema = z.object({
  title: z.string().optional(),
  content: z.string().optional(),
  markdown: z.string().optional(),
})

// DeepSeek 官方联网搜索与正文抓取通道（配置 SEARCH_API_KEY 后自动启用）
export async function scoutDeepSeek(query: string, limit: number): Promise<DsDoc[]> {
  const env = readEnv()
  if (!env.searchKey) {
    return []
  }
  const base = env.searchBase.replace(TAIL_SLASH_RE, '')
  try {
    const res = await fetch(`${base}${SEARCH_PATH}`, {
      method: POST_METHOD,
      headers: { authorization: `Bearer ${env.searchKey}`, 'content-type': JSON_TYPE },
      body: JSON.stringify({ query, limit }),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    if (!res.ok) {
      return []
    }
    const parsed = dsHitSchema.safeParse(await res.json())
    if (!parsed.success) {
      return []
    }
    const picks = parsed.data.results.filter((hit) => hit.url && !BAD_HOST_RE.test(hit.url)).slice(0, limit)
    const docs = await Promise.all(
      picks.map((hit) => _fetchPage(base, env.searchKey, hit.url ?? '', hit.title ?? '')),
    )
    return docs.filter((doc): doc is DsDoc => doc !== null)
  } catch (cause) {
    log.warn('ds_scout_failed', { detail: String(cause) })
    return []
  }
}

async function _fetchPage(base: string, key: string, url: string, fallback: string): Promise<DsDoc | null> {
  try {
    const res = await fetch(`${base}${FETCH_PATH}`, {
      method: POST_METHOD,
      headers: { authorization: `Bearer ${key}`, 'content-type': JSON_TYPE },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(HTML_TIMEOUT_MS),
    })
    if (!res.ok) {
      return null
    }
    const parsed = dsPageSchema.safeParse(await res.json())
    const body = parsed.success ? (parsed.data.markdown ?? parsed.data.content ?? '').trim() : ''
    if (body.length < MIN_BODY_LEN) {
      return null
    }
    const html = _mdToHtml(body)
    const host = _hostOf(url)
    return {
      title: (parsed.success ? parsed.data.title : '') || fallback || host,
      url,
      source: host,
      author: host,
      html,
      summary: _plainText(html).slice(0, SUMMARY_LEN),
      isPrereq: false,
    }
  } catch {
    return null
  }
}

function _mdToHtml(raw: string): string {
  return raw
    .split(BLANK_RE)
    .map((block) => block.trim())
    .filter(Boolean)
    .slice(0, MAX_PARAS)
    .map((block) => {
      const head = MD_HEAD_RE.exec(block)
      return head ? `<h2>${_esc(head[1] ?? '')}</h2>` : `<p>${_esc(block)}</p>`
    })
    .join(NEWLINE)
}

function _esc(text: string): string {
  return text.replace(/&/g, ESC_AMP).replace(/</g, ESC_LT).replace(/>/g, ESC_GT)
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
