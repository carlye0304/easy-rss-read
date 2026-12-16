import { prereqSchema, tutorChipSchema } from '@easy-rss/shared'
import type { CanvasCheckOut, PrereqItem, TutorChip } from '@easy-rss/shared'
import { z } from 'zod'
import { readEnv } from '@/config/env'
import { log } from '@/infra/logger'

export interface ClarifyOut {
  readonly reply: string
  readonly prereqs: readonly PrereqItem[]
  readonly chips: readonly TutorChip[]
}

export interface ReplyOut {
  readonly reply: string
  readonly chips?: readonly TutorChip[]
  readonly goal?: string
  readonly level?: string
  readonly addKnown?: readonly string[]
  readonly addGaps?: readonly string[]
  readonly addPrefs?: readonly string[]
  readonly nextHint?: string
}

interface RouteOption {
  readonly base: string
  readonly key: string
  readonly model: string
}

interface ChatMsg {
  readonly role: string
  readonly content: string | readonly unknown[]
}

const TIMEOUT_MS = 45_000
const CHAT_PATH = '/chat/completions'
const TAIL_SLASH_RE = /\/+$/
const JSON_BODY_RE = /\{[\s\S]*\}/
const TEMP = 0.35
const ROLE_SYS = 'system'
const ROLE_USR = 'user'
const ROLE_AST = 'assistant'
const JSON_TYPE = 'application/json'
const POST_METHOD = 'POST'
const ROUTE_TUTOR = 'tutor'
const ROUTE_WORK = 'worker'
const PART_TEXT = 'text'
const PART_IMG = 'image_url'
const VISION_ASK = '请验收当前画布排版与清晰度。'
const CACHE_HIT_KEY = 'prompt_cache_hit_tokens'
const CACHE_MISS_KEY = 'prompt_cache_miss_tokens'

const CLARIFY_PROMPT = `You are a concise, thoughtful personal learning companion in Chinese.
When a user says they want to learn a topic:
1. Clarify their goal/level in 1-2 short natural sentences (no fluff).
2. List 2-4 essential prerequisite concepts (each with id, short label, 1-line reason, known=false).
3. Provide 3 concise one-tap reply chips so a lazy user can answer with 1 click.
Reply with JSON only:
{"reply":string,"prereqs":[{"id":string,"label":string,"reason":string,"known":false}],"chips":[{"id":string,"label":string,"value":string}]}`

const REPLY_PROMPT = `You are a personal learning companion who remembers the user's long-term topic memory across compacted history.
Speak in concise, warm Simplified Chinese. Always reference what they already know, avoid repeating basics they mastered, and proactively guide their next step.
Extract any newly revealed durable memory updates (goal, level, addKnown, addGaps, addPrefs, nextHint).
Provide 2-3 one-tap follow-up chips (use value "__CURATE__" if suggesting building/updating the reading path, or "__NEXT__" if suggesting fetching the next article).
Reply with JSON only:
{"reply":string,"chips":[{"id":string,"label":string,"value":string}],"goal"?:string,"level"?:string,"addKnown"?:[string],"addGaps"?:[string],"addPrefs"?:[string],"nextHint"?:string}`

const COMPACT_PROMPT = `Compress the older learning dialogue into a tight Simplified Chinese summary (<= 240 chars) preserving key breakthroughs, questions, preferences, and knowledge gaps.
Reply with JSON only: {"summary":string}`

const VISION_PROMPT = `Inspect this mind map / freeform canvas screenshot visually.
Check for overlapping cards, broken hierarchy, clutter, or readability issues.
Reply in concise Simplified Chinese JSON only: {"ok":boolean,"note":string,"fixed":0}`

const clarifySchema = z.object({
  reply: z.string().min(1),
  prereqs: z.array(prereqSchema).min(1),
  chips: z.array(tutorChipSchema).min(1),
})

const replySchema = z.object({
  reply: z.string().min(1),
  chips: z.array(tutorChipSchema).default([]),
  goal: z.string().optional(),
  level: z.string().optional(),
  addKnown: z.array(z.string()).optional(),
  addGaps: z.array(z.string()).optional(),
  addPrefs: z.array(z.string()).optional(),
  nextHint: z.string().optional(),
})

const compactSchema = z.object({ summary: z.string().min(1) })
const visionSchema = z.object({ ok: z.boolean(), note: z.string().min(1), fixed: z.number().int().optional() })

const chatSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.record(z.string(), z.number().optional()).optional(),
})

export function tutorAiReady(): boolean {
  const option = _routeOf(ROUTE_TUTOR)
  return Boolean(option.base && option.key)
}

export async function llmClarify(topic: string): Promise<ClarifyOut | null> {
  return _askJson(ROUTE_TUTOR, [
    { role: ROLE_SYS, content: CLARIFY_PROMPT },
    { role: ROLE_USR, content: JSON.stringify({ topic }) },
  ], clarifySchema)
}

// 严格三段式前缀：固定系统提示 -> 稳定记忆块 -> 动态对话流，便于命中供应商前缀缓存
export async function llmReply(payload: {
  readonly memory: string
  readonly history: readonly { readonly role: string; readonly text: string }[]
  readonly article?: string
  readonly message: string
}): Promise<ReplyOut | null> {
  const msgs: ChatMsg[] = [
    { role: ROLE_SYS, content: REPLY_PROMPT },
    { role: ROLE_SYS, content: payload.memory },
    ...payload.history.map((turn): ChatMsg => ({
      role: turn.role === ROLE_USR ? ROLE_USR : ROLE_AST,
      content: turn.text,
    })),
    {
      role: ROLE_USR,
      content: payload.article ? `${payload.message}\n\n[当前文章]\n${payload.article}` : payload.message,
    },
  ]
  return _askJson(ROUTE_TUTOR, msgs, replySchema)
}

export async function llmCompact(payload: {
  readonly prevSummary: string
  readonly turns: readonly { readonly role: string; readonly text: string }[]
}): Promise<string | null> {
  const out = await _askJson(ROUTE_WORK, [
    { role: ROLE_SYS, content: COMPACT_PROMPT },
    { role: ROLE_USR, content: JSON.stringify(payload) },
  ], compactSchema)
  return out?.summary ?? null
}

// 视觉自检：把渲染后的画布截图交给具备视觉能力的大模型做美观度验收
export async function llmCanvasCheck(imageData: string, note?: string): Promise<CanvasCheckOut | null> {
  const prompt = note ? `${VISION_PROMPT}\n关注点：${note}` : VISION_PROMPT
  const out = await _askJson(ROUTE_TUTOR, [
    { role: ROLE_SYS, content: prompt },
    {
      role: ROLE_USR,
      content: [
        { type: PART_TEXT, text: VISION_ASK },
        { type: PART_IMG, image_url: { url: imageData } },
      ],
    },
  ], visionSchema)
  return out ? { ok: out.ok, note: out.note, fixed: out.fixed ?? 0 } : null
}

async function _askJson<T>(
  route: typeof ROUTE_TUTOR | typeof ROUTE_WORK,
  messages: readonly ChatMsg[],
  schema: z.ZodType<T>,
): Promise<T | null> {
  const text = await _callChat(route, messages)
  const body = text ? JSON_BODY_RE.exec(text)?.[0] : undefined
  if (!body) {
    return null
  }
  try {
    const parsed = schema.safeParse(JSON.parse(body))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

async function _callChat(
  route: typeof ROUTE_TUTOR | typeof ROUTE_WORK,
  messages: readonly ChatMsg[],
): Promise<string | null> {
  const option = _routeOf(route)
  if (!option.base || !option.key) {
    return null
  }
  try {
    const res = await fetch(`${option.base.replace(TAIL_SLASH_RE, '')}${CHAT_PATH}`, {
      method: POST_METHOD,
      headers: { authorization: `Bearer ${option.key}`, 'content-type': JSON_TYPE },
      body: JSON.stringify({ model: option.model, temperature: TEMP, messages }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      log.warn('llm_tutor_rejected', { route, status: res.status })
      return null
    }
    const raw = chatSchema.safeParse(await res.json())
    if (!raw.success) {
      return null
    }
    _logCache(route, raw.data.usage)
    return raw.data.choices[0]?.message.content ?? null
  } catch (cause) {
    log.warn('llm_tutor_failed', { route, detail: String(cause) })
    return null
  }
}

function _routeOf(route: typeof ROUTE_TUTOR | typeof ROUTE_WORK): RouteOption {
  const env = readEnv()
  if (route === ROUTE_WORK) {
    return {
      base: env.workerBase || env.aiBase,
      key: env.workerKey || env.aiKey,
      model: env.workerModel || env.aiModel,
    }
  }
  return {
    base: env.tutorBase || env.aiBase,
    key: env.tutorKey || env.aiKey,
    model: env.tutorModel || env.aiModel,
  }
}

function _logCache(route: string, usage: Record<string, number | undefined> | undefined): void {
  const hit = usage?.[CACHE_HIT_KEY]
  if (hit !== undefined) {
    log.info('llm_cache_usage', { route, hit, miss: usage?.[CACHE_MISS_KEY] ?? 0 })
  }
}
