import { TUTOR_PHASE, TUTOR_ROLE } from '@easy-rss/shared'
import type { MemEditIn, PrereqItem, TopicMem, TutorSig, TutorTurn } from '@easy-rss/shared'

export interface MemDelta {
  readonly goal?: string
  readonly level?: string
  readonly addKnown?: readonly string[]
  readonly addGaps?: readonly string[]
  readonly addPrefs?: readonly string[]
  readonly nextHint?: string
}

export interface CompactOut {
  readonly summary: string
  readonly keepIds: readonly string[]
  readonly dropIds: readonly string[]
  readonly count: number
}

interface TagPair {
  readonly known: string[]
  readonly gaps: string[]
}

const RECENT_KEEP = 6
const FORCE_KEEP = 2
const COMPACT_MIN = 8
const TAG_CAP = 16
const SUMMARY_CAP = 900
const LINE_CAP = 110
const SEP_LINE = '；'
const SEP_TAG = '、'
const NEWLINE = '\n'
const SPACE = ' '
const ELLIPSIS = '…'
const GOAL_PREFIX = /(?:目标|想要|用来|为了|打算|goal)[:：\s]*([^。；\n]{2,36})/i
const KNOWN_PREFIX = /(?:已掌握|会|懂|了解|熟悉|学过)[:：\s]*([^。；\n]{2,36})/i
const GAP_PREFIX = /(?:不懂|不太会|薄弱|卡在|想补|缺)[:：\s]*([^。；\n]{2,36})/i
const PREF_RULES: readonly (readonly [RegExp, string])[] = Object.freeze([
  [/实战|项目|代码|例子|动手/i, '偏好实战与代码示例'],
  [/原理|底层|论文|推导|架构/i, '偏好底层原理与架构拆解'],
  [/短|快|精华|速览|重点/i, '偏好高密度精简重点'],
  [/双语|英文|原文/i, '偏好英文原文与双语对照'],
  [/系统|从零|循序/i, '偏好循序渐进系统学习'],
])
const LEVEL_RULES: readonly (readonly [RegExp, string])[] = Object.freeze([
  [/零基础|刚入门|新手|完全没学/i, '零基础入门'],
  [/有基础|用过|写过|了解一些|进阶/i, '有实践基础·系统进阶'],
  [/深入|源码|架构|专家|生产/i, '深入底层与生产实战'],
])

export function emptyMem(boardId: string, topic: string, now: number): TopicMem {
  return {
    boardId,
    topic: topic.trim(),
    goal: '',
    level: '',
    phase: TUTOR_PHASE.CLARIFY,
    known: [],
    gaps: [],
    prefs: [],
    prereqs: [],
    summary: '',
    compacted: 0,
    nextHint: '',
    updatedAt: now,
  }
}

export function extractDelta(text: string): MemDelta {
  const goal = _matchGroup(text, GOAL_PREFIX)
  const level = _matchRule(text, LEVEL_RULES)
  const known = _matchGroup(text, KNOWN_PREFIX)
  const gap = _matchGroup(text, GAP_PREFIX)
  const prefs = PREF_RULES.filter(([re]) => re.test(text)).map(([, label]) => label)
  return {
    goal,
    level,
    addKnown: known ? [known] : [],
    addGaps: gap ? [gap] : [],
    addPrefs: prefs,
  }
}

export function mergeMem(base: TopicMem, delta: MemDelta, now: number): TopicMem {
  const known = _mergeTags(base.known, delta.addKnown ?? [])
  const knownSet = new Set(known)
  const gaps = _mergeTags(base.gaps, delta.addGaps ?? []).filter((item) => !knownSet.has(item))
  return {
    ...base,
    goal: _pickText(delta.goal, base.goal),
    level: _pickText(delta.level, base.level),
    known,
    gaps,
    prefs: _mergeTags(base.prefs, delta.addPrefs ?? []),
    nextHint: _pickText(delta.nextHint, base.nextHint),
    updatedAt: now,
  }
}

export function applyEdit(base: TopicMem, edit: MemEditIn, now: number): TopicMem {
  const prereqs = edit.prereqs ?? base.prereqs
  const tags = _resolveTags(base, edit, prereqs)
  return {
    ...base,
    topic: edit.topic ?? base.topic,
    goal: edit.goal ?? base.goal,
    level: edit.level ?? base.level,
    known: tags.known,
    gaps: tags.gaps,
    prefs: edit.prefs ?? base.prefs,
    prereqs,
    updatedAt: now,
  }
}

export function needsCompact(turns: readonly TutorTurn[]): boolean {
  return turns.length >= COMPACT_MIN
}

// 压缩旧轮对话为滚动摘要，只保留最近 N 轮原文，但结构化长期记忆永不丢失
export function compactTurns(
  turns: readonly TutorTurn[],
  prevSummary: string,
  extraNote?: string,
  force = false,
): CompactOut {
  const keep = force ? FORCE_KEEP : RECENT_KEEP
  if (turns.length <= keep) {
    return {
      summary: _pickText(extraNote, prevSummary),
      keepIds: turns.map((turn) => turn.id),
      dropIds: [],
      count: 0,
    }
  }
  const split = turns.length - keep
  const older = turns.slice(0, split)
  const kept = turns.slice(split)
  const folded = _pickText(extraNote, _foldLines(prevSummary, older))
  return {
    summary: _clip(folded, SUMMARY_CAP),
    keepIds: kept.map((turn) => turn.id),
    dropIds: older.map((turn) => turn.id),
    count: older.length,
  }
}

// 把持久化核心记忆、滚动摘要和阅读行为信号合成给伴侣的高密资料
export function memoryPrompt(mem: TopicMem, sig: TutorSig): string {
  const rows: string[] = [
    `主题：${mem.topic}`,
    mem.goal ? `目标：${mem.goal}` : '',
    mem.level ? `基础：${mem.level}` : '',
    mem.known.length > 0 ? `已掌握：${mem.known.join(SEP_TAG)}` : '',
    mem.gaps.length > 0 ? `待补前置/薄弱点：${mem.gaps.join(SEP_TAG)}` : '',
    mem.prefs.length > 0 ? `学习偏好：${mem.prefs.join(SEP_TAG)}` : '',
    mem.summary ? `历史压缩摘要：${mem.summary}` : '',
    sig.words.length > 0 ? `近期查词：${sig.words.join(SEP_TAG)}` : '',
    `进度：已完成 ${String(sig.doneSteps)}/${String(sig.totalSteps)} 篇，脑图节点 ${String(sig.nodes)}，复习卡 ${String(sig.cards)}`,
  ]
  return rows.filter(Boolean).join(NEWLINE)
}

function _resolveTags(base: TopicMem, edit: MemEditIn, prereqs: readonly PrereqItem[]): TagPair {
  const synced = edit.prereqs ? _syncPrereqTags(base, prereqs) : { known: base.known, gaps: base.gaps }
  return {
    known: edit.known ?? synced.known,
    gaps: edit.gaps ?? synced.gaps,
  }
}

function _syncPrereqTags(base: TopicMem, prereqs: readonly PrereqItem[]): TagPair {
  const labels = new Set(prereqs.map((item) => item.label))
  const baseKnown = base.known.filter((item) => !labels.has(item))
  const baseGaps = base.gaps.filter((item) => !labels.has(item))
  const addKnown = prereqs.filter((item) => item.known).map((item) => item.label)
  const addGaps = prereqs.filter((item) => !item.known).map((item) => item.label)
  return { known: _mergeTags(baseKnown, addKnown), gaps: _mergeTags(baseGaps, addGaps) }
}

function _foldLines(prev: string, older: readonly TutorTurn[]): string {
  const userBits = older
    .filter((turn) => turn.role === TUTOR_ROLE.USER)
    .map((turn) => _clip(turn.text, LINE_CAP))
  const parts = [prev.trim(), ...userBits].filter(Boolean)
  return [...new Set(parts)].join(SEP_LINE)
}

function _mergeTags(base: readonly string[], extra: readonly string[]): string[] {
  const out = [...base]
  for (const raw of extra) {
    const item = raw.trim()
    if (item && !out.includes(item)) {
      out.push(item)
    }
  }
  return out.slice(-TAG_CAP)
}

function _pickText(next: string | undefined, fallback: string): string {
  const clean = next?.trim()
  return clean || fallback
}

function _matchGroup(text: string, re: RegExp): string | undefined {
  const hit = re.exec(text)
  return hit?.[1]?.trim() || undefined
}

function _matchRule(text: string, rules: readonly (readonly [RegExp, string])[]): string | undefined {
  const found = rules.find(([re]) => re.test(text))
  return found?.[1]
}

function _clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, SPACE).trim()
  if (clean.length <= max) {
    return clean
  }
  return `${clean.slice(0, max - 1)}${ELLIPSIS}`
}
