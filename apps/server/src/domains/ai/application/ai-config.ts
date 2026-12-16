import { AI_CHANNEL } from '@easy-rss/shared'
import type { AiChannel, AiConfig, AiConfigIn, AiSlot, AiSlotIn, AiTestOut } from '@easy-rss/shared'
import { readEnv, setAiOverride } from '@/config/env'
import { readStoredAi, writeStoredAi } from '@/domains/ai/infrastructure/ai-config-store'
import type { StoredAiConfig, StoredAiSlot } from '@/domains/ai/infrastructure/ai-config-store'
import { probeEndpoint } from '@/gateway/llm'

const HINT_HEAD = 3
const HINT_TAIL = 4
const HINT_MIN = 8
const MASK_DOTS = '•••'
const ERR_NO_KEY = 'Missing baseUrl or apiKey'
const ERR_SLICE = 240

export function getAiConfig(): AiConfig {
  const env = readEnv()
  return {
    main: _maskSlot(env.aiBase, env.aiModel, env.aiKey),
    tutor: _maskSlot(env.tutorBase, env.tutorModel, env.tutorKey),
    search: _maskSlot(env.searchBase, '', env.searchKey),
    worker: _maskSlot(env.workerBase, env.workerModel, env.workerKey),
  }
}

export function saveAiConfig(input: AiConfigIn, now: number): AiConfig {
  const cur = readStoredAi()
  const next: StoredAiConfig = {
    main: _mergeSlot(cur.main, input.main),
    tutor: _mergeSlot(cur.tutor, input.tutor),
    search: _mergeSlot(cur.search, input.search),
    worker: _mergeSlot(cur.worker, input.worker),
  }
  writeStoredAi(next, now)
  setAiOverride({
    aiBase: next.main.baseUrl,
    aiKey: next.main.apiKey,
    aiModel: next.main.model,
    tutorBase: next.tutor.baseUrl,
    tutorKey: next.tutor.apiKey,
    tutorModel: next.tutor.model,
    searchBase: next.search.baseUrl,
    searchKey: next.search.apiKey,
    workerBase: next.worker.baseUrl,
    workerKey: next.worker.apiKey,
    workerModel: next.worker.model,
  })
  return getAiConfig()
}

export async function testAiChannel(channel: AiChannel): Promise<AiTestOut> {
  const target = _resolveTarget(channel)
  const started = Date.now()
  if (!target.base || !target.key) {
    return {
      ok: false,
      channel,
      status: 0,
      model: target.model,
      ms: 0,
      error: ERR_NO_KEY,
    }
  }
  try {
    const res = await probeEndpoint(target.base, target.key, target.model, channel === AI_CHANNEL.SEARCH)
    const ms = Date.now() - started
    const errText = res.ok ? '' : (await res.text()).slice(0, ERR_SLICE)
    return {
      ok: res.ok,
      channel,
      status: res.status,
      model: target.model,
      ms,
      error: errText,
    }
  } catch (cause) {
    return {
      ok: false,
      channel,
      status: 0,
      model: target.model,
      ms: Date.now() - started,
      error: String(cause).slice(0, ERR_SLICE),
    }
  }
}

interface ProbeTarget {
  readonly base: string
  readonly key: string
  readonly model: string
}

function _resolveTarget(channel: AiChannel): ProbeTarget {
  const env = readEnv()
  if (channel === AI_CHANNEL.SEARCH) {
    return { base: env.searchBase, key: env.searchKey, model: '' }
  }
  if (channel === AI_CHANNEL.TUTOR) {
    return { base: env.tutorBase || env.aiBase, key: env.tutorKey || env.aiKey, model: env.tutorModel || env.aiModel }
  }
  if (channel === AI_CHANNEL.WORKER) {
    return { base: env.workerBase || env.aiBase, key: env.workerKey || env.aiKey, model: env.workerModel || env.aiModel }
  }
  return { base: env.aiBase, key: env.aiKey, model: env.aiModel }
}

function _mergeSlot(cur: StoredAiSlot, patch: AiSlotIn | undefined): StoredAiSlot {
  if (!patch) {
    return cur
  }
  let apiKey = cur.apiKey
  if (patch.clearKey) {
    apiKey = ''
  } else if (patch.apiKey) {
    apiKey = patch.apiKey
  }
  return {
    baseUrl: patch.baseUrl === undefined ? cur.baseUrl : patch.baseUrl,
    model: patch.model === undefined ? cur.model : patch.model,
    apiKey,
  }
}

function _maskSlot(baseUrl: string, model: string, key: string): AiSlot {
  return {
    baseUrl,
    model,
    hasKey: Boolean(key),
    keyHint: _hint(key),
  }
}

function _hint(key: string): string {
  if (!key) {
    return ''
  }
  if (key.length < HINT_MIN) {
    return MASK_DOTS
  }
  return `${key.slice(0, HINT_HEAD)}${MASK_DOTS}${key.slice(-HINT_TAIL)}`
}
