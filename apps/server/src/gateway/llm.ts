import { PARA_KIND } from '@easy-rss/shared'
import type { ParaKind } from '@easy-rss/shared'
import { z } from 'zod'
import { readEnv } from '@/config/env'
import { log } from '@/infra/logger'

export interface LlmBlock {
  index: number
  kind: ParaKind
  text: string
}

export interface LlmKeep {
  index: number
  kind: ParaKind
}

export interface GlossIn {
  word: string
  lemma: string
  sentence: string
}

interface ChatIn<T> {
  system: string
  user: string
  schema: z.ZodType<T>
}

const LLM_TIMEOUT_MS = 60_000
const CHAT_PATH = '/chat/completions'
const TAIL_SLASH_RE = /\/+$/
const JSON_BODY_RE = /\{[\s\S]*\}/
const ROLE_SYSTEM = 'system'
const ROLE_USER = 'user'
const TEMPERATURE = 0.2
const JSON_TYPE = 'application/json'
const POST_METHOD = 'POST'

const PICK_PROMPT = `You clean RSS article blocks for a reading app.
Input: JSON {"blocks":[{"i":number,"kind":string,"text":string}]} in reading order.
Drop navigation, share/social buttons, ads, newsletter or subscribe prompts, related-article lists, author bios, cookie notices, comment widgets and other boilerplate.
Keep every block of the real article body, including headings, quotes, list items, code and meaningful images.
You may fix "kind" to one of: title, subtitle, text, quote, item, code, image (image only for image blocks).
Reply with JSON only: {"keep":[{"i":number,"kind":string}]} in reading order. Never rewrite text.`

const TRANS_PROMPT = `You are a professional technical translator. Translate each English string into fluent, natural Simplified Chinese.
Keep product names, model names, code, numbers and URLs unchanged. Do not merge, split, skip or explain items.
Input: JSON {"items":[string]}. Reply with JSON only: {"items":[string]} with exactly the same number of items in the same order.`

const GLOSS_PROMPT = `You are an English-Chinese dictionary for readers of AI and technology articles.
Given a word, its lemma and the sentence it appears in, explain the meaning of the word in this sentence in concise Simplified Chinese (at most 20 characters, no pinyin, no English).
Reply with JSON only: {"meaning":string}.`

const keepSchema = z.object({
  keep: z.array(
    z.object({
      i: z.number().int().nonnegative(),
      kind: z.nativeEnum(PARA_KIND),
    }),
  ),
})

const itemsSchema = z.object({ items: z.array(z.string()) })
const glossSchema = z.object({ meaning: z.string().trim().min(1) })

const chatSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable() }),
      }),
    )
    .min(1),
})

export function llmReady(): boolean {
  const env = readEnv()
  return Boolean(env.aiBase && env.aiKey)
}

// LLM 只挑选要保留的块并修正类型，不改写原文，保证段落 pid 与原版一致
export async function llmPick(blocks: LlmBlock[]): Promise<LlmKeep[] | null> {
  const input = { blocks: blocks.map((block) => ({ i: block.index, kind: block.kind, text: block.text })) }
  const out = await _chatJson({ system: PICK_PROMPT, user: JSON.stringify(input), schema: keepSchema })
  return out ? out.keep.map((item) => ({ index: item.i, kind: item.kind })) : null
}

export async function llmTranslate(texts: string[]): Promise<string[] | null> {
  const out = await _chatJson({ system: TRANS_PROMPT, user: JSON.stringify({ items: texts }), schema: itemsSchema })
  if (!out || out.items.length !== texts.length) {
    return null
  }
  return out.items
}

export async function llmGloss(input: GlossIn): Promise<string | null> {
  const out = await _chatJson({ system: GLOSS_PROMPT, user: JSON.stringify(input), schema: glossSchema })
  return out ? out.meaning : null
}

const PROBE_MS = 12_000
const SEARCH_PATH = '/v1/tools/search'
const PROBE_TOKENS = 4
const PROBE_PROMPT = 'ok'

export function probeEndpoint(
  base: string,
  key: string,
  model: string,
  isSearch: boolean,
): Promise<Response> {
  const root = base.replace(TAIL_SLASH_RE, '')
  const url = isSearch ? `${root}${SEARCH_PATH}` : `${root}${CHAT_PATH}`
  const body = isSearch
    ? { query: PROBE_PROMPT, max_results: 1 }
    : { model, max_tokens: PROBE_TOKENS, messages: [{ role: ROLE_USER, content: PROBE_PROMPT }] }
  return fetch(url, {
    method: POST_METHOD,
    headers: { authorization: `Bearer ${key}`, 'content-type': JSON_TYPE },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(PROBE_MS),
  })
}

async function _chatJson<T>(input: ChatIn<T>): Promise<T | null> {
  if (!llmReady()) {
    return null
  }
  try {
    const content = await _chat(input.system, input.user)
    const body = content ? JSON_BODY_RE.exec(content)?.[0] : undefined
    if (!body) {
      return null
    }
    const parsed = input.schema.safeParse(JSON.parse(body))
    return parsed.success ? parsed.data : null
  } catch (cause) {
    log.warn('llm call failed', { reason: String(cause) })
    return null
  }
}

async function _chat(system: string, user: string): Promise<string | null> {
  const env = readEnv()
  const res = await fetch(`${env.aiBase.replace(TAIL_SLASH_RE, '')}${CHAT_PATH}`, {
    method: POST_METHOD,
    headers: {
      authorization: `Bearer ${env.aiKey}`,
      'content-type': JSON_TYPE,
    },
    body: JSON.stringify({
      model: env.aiModel,
      temperature: TEMPERATURE,
      messages: [
        { role: ROLE_SYSTEM, content: system },
        { role: ROLE_USER, content: user },
      ],
    }),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
  })
  if (!res.ok) {
    log.warn('llm rejected', { status: res.status })
    return null
  }
  const parsed = chatSchema.safeParse(await res.json())
  return parsed.success ? (parsed.data.choices[0]?.message.content ?? null) : null
}
