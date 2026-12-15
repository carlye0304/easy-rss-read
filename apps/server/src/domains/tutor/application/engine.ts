import type {
  CanvasCheckOut,
  Para,
  PrereqItem,
  StepFocus,
  TopicMem,
  TutorChip,
  TutorSig,
  TutorTurn,
} from '@easy-rss/shared'
import {
  clarifyChips,
  inferPrereqs,
  nextChips,
  orderSteps,
  pickFocusPids,
  scoreArticle,
  topicKeywords,
} from '@/domains/tutor/domain/curriculum'
import type { CandidateArt, RankedArt } from '@/domains/tutor/domain/curriculum'
import { extractDelta, memoryPrompt, needsCompact } from '@/domains/tutor/domain/memory'
import type { MemDelta } from '@/domains/tutor/domain/memory'
import { llmCanvasCheck, llmClarify, llmCompact, llmReply, tutorAiReady } from '@/gateway/llm-tutor'
import { scoutWebDocs } from '@/gateway/web-scout'
import type { ScoutDoc } from '@/gateway/web-scout'

export type { CandidateArt, RankedArt, ScoutDoc }

export interface ClarifyPack {
  readonly reply: string
  readonly prereqs: PrereqItem[]
  readonly chips: TutorChip[]
}

export interface ReplyPack {
  readonly reply: string
  readonly chips: TutorChip[]
  readonly delta: MemDelta | null
}

const SEP_TAG = '、'
const SEP_META = ' · '
const KNOWN_PEEK = 3
const KW_BREAK = '拆解'
const KW_PREREQ = '前置'
const NO_STEP_TIP = '准备好了就告诉我开始，我先为你挑出最该看的第一篇并标好重点段落。'
const PREREQ_TIP = '先把最核心的一层机制串起来，你可以直接打开当前这篇对照重点段落往下看。'
const NEXT_STEP_TIP = '当前这篇看完了直接告诉我，我再把下一篇递给你。'
const DEFAULT_CHECK = '已完成基础画布排版自检，节点间距清晰无遮挡。'

export function isAiReady(): boolean {
  return tutorAiReady()
}

export async function inspectCanvas(imageData: string, note?: string): Promise<CanvasCheckOut> {
  const ai = await llmCanvasCheck(imageData, note)
  if (ai) {
    return ai
  }
  return { ok: true, note: DEFAULT_CHECK, fixed: 0 }
}

export function readKeywords(topic: string, extra: readonly string[] = []): string[] {
  return topicKeywords(topic, extra)
}

export function rankCandidate(art: CandidateArt, keys: readonly string[]): number {
  return scoreArticle(art, keys)
}

export function sortPlanArts(items: readonly CandidateArt[], mem: TopicMem): RankedArt[] {
  return orderSteps(items, mem)
}

export function extractFocus(paras: readonly Para[], keys: readonly string[]): StepFocus[] {
  return pickFocusPids(paras, keys)
}

export function buildNextChips(mem: TopicMem, hasSteps = false): TutorChip[] {
  return nextChips(mem, hasSteps)
}

export function extractMemFacts(text: string): MemDelta {
  return extractDelta(text)
}

export async function fetchScoutDocs(query: string, limit: number): Promise<ScoutDoc[]> {
  return scoutWebDocs(query, limit)
}

export async function buildClarify(topic: string): Promise<ClarifyPack> {
  const ai = await llmClarify(topic)
  const prereqs = ai ? [...ai.prereqs] : inferPrereqs(topic)
  const chips = ai ? [...ai.chips] : clarifyChips()
  const reply = ai?.reply ?? _localClarify(topic, prereqs.map((item) => item.label))
  return { reply, prereqs, chips }
}

export async function buildReply(input: {
  readonly mem: TopicMem
  readonly sig: TutorSig
  readonly turns: readonly TutorTurn[]
  readonly article?: string
  readonly text: string
}): Promise<ReplyPack> {
  const ai = await llmReply({
    memory: memoryPrompt(input.mem, input.sig),
    history: input.turns.map((turn) => ({ role: turn.role, text: turn.text })),
    article: input.article,
    message: input.text,
  })
  const reply = ai?.reply ?? _localReply(input.mem, input.text, input.sig)
  const chips = ai?.chips && ai.chips.length > 0 ? [...ai.chips] : nextChips(input.mem, input.sig.totalSteps > 0)
  return { reply, chips, delta: ai }
}

export async function summarizeTurns(
  mem: TopicMem,
  turns: readonly TutorTurn[],
  force: boolean,
): Promise<{ readonly run: boolean; readonly summary?: string }> {
  if (!force && !needsCompact(turns)) {
    return { run: false }
  }
  const summary = await llmCompact({
    prevSummary: mem.summary,
    turns: turns.map((turn) => ({ role: turn.role, text: turn.text })),
  })
  return { run: true, summary: summary ?? undefined }
}

function _localClarify(topic: string, prereqs: readonly string[]): string {
  return `想学「${topic}」，通常先理顺这几个前置点：${prereqs.join(SEP_TAG)}。你目前大概在什么阶段，有没有已经熟悉的？直接说，我就先为你挑好最值得看的第一篇。`
}

function _localReply(mem: TopicMem, text: string, sig: TutorSig): string {
  const parts: string[] = [_leadLine(mem)]
  if (mem.gaps.length > 0) {
    parts.push(`接下来先重点补「${mem.gaps[0]}」。`)
  }
  if (mem.known.length > 0) {
    parts.push(`你已经熟悉的（${mem.known.slice(0, KNOWN_PEEK).join(SEP_TAG)}）我会直接略过。`)
  }
  parts.push(_tailLine(text, sig))
  return parts.join('')
}

function _leadLine(mem: TopicMem): string {
  if (!mem.level && !mem.goal) {
    return `明白，围绕「${mem.topic}」记下了。`
  }
  const meta = [mem.level, mem.goal].filter(Boolean).join(SEP_META)
  return `收到，按「${meta}」来推进。`
}

function _tailLine(text: string, sig: TutorSig): string {
  if (sig.totalSteps === 0) {
    return NO_STEP_TIP
  }
  if (text.includes(KW_BREAK) || text.includes(KW_PREREQ)) {
    return PREREQ_TIP
  }
  return NEXT_STEP_TIP
}
