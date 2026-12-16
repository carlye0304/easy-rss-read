import { AI_ENGINE } from '@easy-rss/shared'
import type { AiEngine } from '@easy-rss/shared'
import { alignSegments, glossText, isChineseText, polishTechTrans } from '@/domains/ai/domain/local-trans'
import { readTrans, saveTrans } from '@/domains/ai/infrastructure/trans-store'
import type { TransHit } from '@/domains/ai/infrastructure/trans-store'
import { llmReady, llmTranslate } from '@/gateway/llm'
import { googleTranslate } from '@/gateway/translate'
import { mapBatches } from '@/util/pool'

export type LineOut = TransHit

const LLM_BATCH_LINES = 40
const LLM_BATCH_CHARS = 6000
const LLM_PARALLEL = 3
const GOOGLE_CHARS = 1800
const GOOGLE_PARALLEL = 3
const NEWLINE = '\n'

const ENGINE_RANK: Readonly<Record<AiEngine, number>> = Object.freeze({
  [AI_ENGINE.LOCAL]: 0,
  [AI_ENGINE.ONLINE]: 1,
  [AI_ENGINE.LLM]: 2,
})

// 每组是一个段落的句子：先查缓存，再 LLM，再 Google（同段一次请求），最后本地词典；新结果写回缓存
export async function translateGroups(groups: string[][]): Promise<LineOut[][]> {
  const lines = [...new Set(groups.flat().filter((line) => line.trim()))]
  const done = _freshHits(readTrans(lines))
  const passthru = llmReady() ? AI_ENGINE.LLM : AI_ENGINE.ONLINE
  for (const line of lines) {
    if (isChineseText(line)) {
      done.set(line, { trans: line.trim(), engine: passthru })
    }
  }
  const fresh = new Map<string, LineOut>()
  if (llmReady()) {
    await _runLlm(_missing(lines, done, fresh), fresh)
  }
  await _runGoogle(groups.map((group) => _missing(group, done, fresh)), fresh)
  for (const line of _missing(lines, done, fresh)) {
    fresh.set(line, { trans: glossText(line), engine: AI_ENGINE.LOCAL })
  }
  saveTrans([...fresh].map(([src, out]) => ({ src, ...out })), Date.now())
  return groups.map((group) => group.map((line) => done.get(line) ?? fresh.get(line) ?? _blank()))
}

export function worstEngine(engines: AiEngine[], fallback: AiEngine): AiEngine {
  if (engines.length === 0) {
    return fallback
  }
  return engines.reduce((worst, engine) => (ENGINE_RANK[engine] < ENGINE_RANK[worst] ? engine : worst))
}

// 本地词典译文不算命中：下次联网时重新翻译
function _freshHits(hits: Map<string, TransHit>): Map<string, LineOut> {
  return new Map([...hits].filter(([, hit]) => hit.engine !== AI_ENGINE.LOCAL && hit.trans))
}

function _missing(lines: string[], done: Map<string, LineOut>, fresh: Map<string, LineOut>): string[] {
  return [...new Set(lines.filter((line) => line.trim() && !done.has(line) && !fresh.has(line)))]
}

async function _runLlm(lines: string[], fresh: Map<string, LineOut>): Promise<void> {
  const batches = _chunk(lines, LLM_BATCH_LINES, LLM_BATCH_CHARS)
  const results = await mapBatches(batches, LLM_PARALLEL, (batch) => llmTranslate(batch))
  for (const [index, batch] of batches.entries()) {
    _keep(fresh, batch, results[index] ?? null, AI_ENGINE.LLM)
  }
}

async function _runGoogle(groups: string[][], fresh: Map<string, LineOut>): Promise<void> {
  const batches = groups.flatMap((group) => _chunk(group, Number.MAX_SAFE_INTEGER, GOOGLE_CHARS))
  const results = await mapBatches(batches, GOOGLE_PARALLEL, async (batch) => {
    const segs = await googleTranslate(batch.join(NEWLINE))
    return segs ? alignSegments(batch, segs) : null
  })
  for (const [index, batch] of batches.entries()) {
    _keep(fresh, batch, results[index] ?? null, AI_ENGINE.ONLINE)
  }
}

function _keep(fresh: Map<string, LineOut>, batch: string[], outs: string[] | null, engine: AiEngine): void {
  if (!outs) {
    return
  }
  for (const [index, line] of batch.entries()) {
    const raw = outs[index]?.trim() ?? ''
    const trans = engine === AI_ENGINE.ONLINE ? polishTechTrans(line, raw) : raw
    if (trans) {
      fresh.set(line, { trans, engine })
    }
  }
}

function _chunk(lines: string[], maxLines: number, maxChars: number): string[][] {
  const batches: string[][] = []
  let current: string[] = []
  let size = 0
  for (const line of lines) {
    const full = current.length >= maxLines || (current.length > 0 && size + line.length > maxChars)
    if (full) {
      batches.push(current)
      current = []
      size = 0
    }
    current.push(line)
    size += line.length + NEWLINE.length
  }
  if (current.length > 0) {
    batches.push(current)
  }
  return batches
}

function _blank(): LineOut {
  return { trans: '', engine: AI_ENGINE.LOCAL }
}
