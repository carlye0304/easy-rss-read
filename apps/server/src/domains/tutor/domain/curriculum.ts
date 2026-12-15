import { PARA_KIND, STEP_STAGE } from '@easy-rss/shared'
import type { Para, PrereqItem, StepFocus, StepStage, TopicMem, TutorChip } from '@easy-rss/shared'

export interface CandidateArt {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly feedTitle: string
  readonly isWeb: boolean
  readonly prereqHit: boolean
}

export interface RankedArt {
  readonly id: string
  readonly stage: StepStage
  readonly reason: string
}

interface PrereqPack {
  readonly match: RegExp
  readonly items: readonly { readonly id: string; readonly label: string; readonly reason: string }[]
}

interface ScoredStep {
  readonly item: CandidateArt
  readonly stage: StepStage
  readonly weight: number
}

interface FocusTheme {
  readonly re: RegExp
  readonly tag: string
}

const MAX_FOCUS = 3
const MIN_PARA_LEN = 55
const HEAD_MIN = 4
const HEAD_MAX = 42
const TIP_LEN = 72
const KEYWORD_MIN = 2
const TITLE_SCORE = 3
const BODY_SCORE = 1
const PARA_KEY_SCORE = 2
const RSS_BONUS = -0.2
const STAGE_PREREQ_W = 0
const STAGE_CORE_W = 1
const STAGE_DEEP_W = 2
const SPACE = ' '
const ELLIPSIS = '…'
const FROM_WEB = '精选延伸'
const FROM_RSS = '订阅库精选'
const CMD_CURATE = '__CURATE__'
const CMD_NEXT = '__NEXT__'
const CHIP_GAP_ID = 'ask-gap'
const CHIP_NEXT_ID = 'go-next'
const CHIP_NEXT_LBL = '这篇看完了，换下一篇'
const CHIP_PLAN_ID = 'go-plan'
const CHIP_PLAN_LBL = '好的，给我看第一篇'
const WORD_SPLIT = /[\s,，。、/|:：;；()（）[\]【】?!？！+-]+/
const INTRO_RE = /\b(intro|guide|overview|primer|basics|what is|fundamentals|components|入门|基础|概览|原理|综述)\b/i
const DEEP_RE = /\b(scaling|production|architecture|benchmark|internals|advanced|deep|safety|governance|源码|生产|架构|实战|优化)\b/i
const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'how', 'from', 'into', 'about', 'learn', 'study', '学习', '如何', '了解'])

const FOCUS_THEMES: readonly FocusTheme[] = Object.freeze([
  { re: /\b(memory|context|state|persist|compaction|记忆|状态)\b/i, tag: '核心机制 · 记忆与状态流转' },
  { re: /\b(tool|function|action|api|policy|guardrail|权限|工具|护栏)\b/i, tag: '关键设计 · 工具调用与安全边界' },
  { re: /\b(eval|benchmark|test|verify|simulation|评估|验证|测试)\b/i, tag: '质量闭环 · 评估与验证方法' },
  { re: /\b(architecture|design|pattern|loop|workflow|架构|流程|模式)\b/i, tag: '系统架构 · 主流程与分层设计' },
  { re: /\b(scale|scaling|production|latency|cost|生产|规模|性能)\b/i, tag: '工程实践 · 规模化与生产权衡' },
  { re: /\b(async|future|runtime|thread|lock|异步|并发|调度)\b/i, tag: '运行原理 · 并发与调度机制' },
  { re: /\b(example|case|study|experiment|trial|案例|实验|实战)\b/i, tag: '实战案例 · 真实场景拆解' },
])

const FALLBACK_TAGS: readonly string[] = Object.freeze([
  '核心观点 · 先抓整体脉络',
  '关键机制 · 重点精读段',
  '延伸思考 · 结论与启发',
])

const BASE_PREREQS = Object.freeze([
  { id: 'core-terms', prefix: true, label: ' 核心概念与术语', reason: '先对齐关键名词，读深度文章不卡壳' },
  { id: 'mental-model', prefix: false, label: '核心工作机制与主流程', reason: '先建立整体框架，再拆细节' },
  { id: 'minimal-demo', prefix: false, label: '最小可运行范例', reason: '用 1 个真实案例把抽象概念落地' },
] as const)

const CLARIFY_CHIPS: readonly TutorChip[] = Object.freeze([
  { id: 'lv-0', label: '从零系统学', value: '我是零基础，想循序渐进系统掌握核心概念' },
  { id: 'lv-1', label: '有基础，直接看实战', value: '我有实践基础，偏好实战与代码示例，直接抓关键设计' },
  { id: 'lv-2', label: '深入底层架构与原理', value: '我想深入底层原理与架构拆解，看高密度一手长文' },
])

const PREREQ_PACKS: readonly PrereqPack[] = Object.freeze([
  {
    match: /agent|智能体|llm|大模型|rag|mcp|prompt|claude/i,
    items: [
      { id: 'llm-api', label: 'LLM 与上下文窗口', reason: '理解 Token、System Prompt 与多轮窗口限制' },
      { id: 'tool-call', label: '工具调用机制', reason: 'Agent 与外部环境交互的核心循环' },
      { id: 'eval-loop', label: '评估与记忆回路', reason: '区分单次问答与可持续迭代的 Agent 系统' },
    ],
  },
  {
    match: /rust|async|tokio|并发|内存安全/i,
    items: [
      { id: 'ownership', label: '所有权与借用', reason: '异步任务跨线程传递的前置心智模型' },
      { id: 'traits', label: 'Trait 与生命周期', reason: '理解 Future / Pin / Send / Sync 约束' },
      { id: 'event-loop', label: '异步 I/O 调度', reason: '理解轮询调度与阻塞隔离' },
    ],
  },
  {
    match: /distributed|分布式|raft|数据库|sqlite|存储|系统设计/i,
    items: [
      { id: 'net-fail', label: '网络分区与重试', reason: '分布式一致性的根本问题来源' },
      { id: 'tx-wal', label: '事务隔离与 WAL', reason: '理解崩溃恢复与并发读写权衡' },
      { id: 'state-mach', label: '复制状态机', reason: '串起共识协议与高可用架构的主线' },
    ],
  },
])

export function topicKeywords(topic: string, extra: readonly string[] = []): string[] {
  const merged = [topic, ...extra].join(SPACE)
  const tokens = merged
    .split(WORD_SPLIT)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length >= KEYWORD_MIN && !STOP_WORDS.has(part))
  return [...new Set(tokens)]
}

export function inferPrereqs(topic: string): PrereqItem[] {
  const pack = PREREQ_PACKS.find((item) => item.match.test(topic))
  if (pack) {
    return pack.items.map((item) => ({ ...item, known: false }))
  }
  return BASE_PREREQS.map((item): PrereqItem => ({
    id: item.id,
    label: item.prefix ? `${topic}${item.label}` : item.label,
    reason: item.reason,
    known: false,
  }))
}

export function clarifyChips(): TutorChip[] {
  return [...CLARIFY_CHIPS]
}

export function nextChips(mem: TopicMem, hasSteps = false): TutorChip[] {
  const gap = mem.gaps[0]
  const out: TutorChip[] = []
  if (!hasSteps) {
    out.push({ id: CHIP_PLAN_ID, label: CHIP_PLAN_LBL, value: CMD_CURATE })
  }
  if (gap) {
    out.push({ id: CHIP_GAP_ID, label: `先讲讲「${gap}」`, value: `用通俗例子先帮我拆解前置知识：${gap}` })
  }
  if (hasSteps) {
    out.push({ id: CHIP_NEXT_ID, label: CHIP_NEXT_LBL, value: CMD_NEXT })
  }
  return out
}

export function scoreArticle(art: CandidateArt, keys: readonly string[]): number {
  const hay = `${art.title} ${art.summary} ${art.feedTitle}`.toLowerCase()
  const titleLow = art.title.toLowerCase()
  let score = 0
  for (const key of keys) {
    if (titleLow.includes(key)) {
      score += TITLE_SCORE
    } else if (hay.includes(key)) {
      score += BODY_SCORE
    }
  }
  return score
}

// 排序规则：缺前置时前置资料排最前 -> 核心主干 -> 深度延展
export function orderSteps(items: readonly CandidateArt[], mem: TopicMem): RankedArt[] {
  const needPrereq = mem.gaps.length > 0
  const scored = items.map((item): ScoredStep => _scoreStep(item, needPrereq))
  scored.sort((a, b) => a.weight - b.weight)
  return scored.map((entry): RankedArt => _toRanked(entry, mem.topic))
}

// 优先提取文章真实小节标题；无小节标题时按语义生成清晰中文导读标签，避免截断半截英文
export function pickFocusPids(paras: readonly Para[], keys: readonly string[]): StepFocus[] {
  const picks: StepFocus[] = []
  const usedTags = new Set<string>()
  let heading = ''
  for (const para of paras) {
    if (_isHeading(para)) {
      heading = _cleanHeading(para.text)
      continue
    }
    const focus = _maybeFocus(para, keys, heading, picks.length, usedTags)
    if (focus) {
      usedTags.add(focus.label)
      picks.push(focus)
      heading = ''
    }
    if (picks.length >= MAX_FOCUS) {
      break
    }
  }
  return picks
}

function _scoreStep(item: CandidateArt, needPrereq: boolean): ScoredStep {
  const stage = _stageOf(item, needPrereq)
  return { item, stage, weight: _stageRank(stage) + (item.isWeb ? 0 : RSS_BONUS) }
}

function _toRanked(entry: ScoredStep, topic: string): RankedArt {
  return {
    id: entry.item.id,
    stage: entry.stage,
    reason: _reasonOf(entry.stage, topic, entry.item.isWeb),
  }
}

function _isHeading(para: Para): boolean {
  return para.kind === PARA_KIND.TITLE || para.kind === PARA_KIND.SUBTITLE
}

function _cleanHeading(raw: string): string {
  const clean = raw.replace(/\s+/g, SPACE).trim()
  if (clean.length < HEAD_MIN) {
    return ''
  }
  return _clip(clean, HEAD_MAX)
}

function _maybeFocus(
  para: Para,
  keys: readonly string[],
  heading: string,
  idx: number,
  usedTags: Set<string>,
): StepFocus | null {
  const clean = para.text.trim()
  if (para.kind === PARA_KIND.IMAGE || clean.length < MIN_PARA_LEN) {
    return null
  }
  if (idx > 0 && _paraScore(clean, keys, heading) <= 0) {
    return null
  }
  const label = _focusLabel(heading, clean, idx, usedTags)
  return { pid: para.pid, label, tip: _clip(clean, TIP_LEN) }
}

function _focusLabel(heading: string, text: string, idx: number, usedTags: Set<string>): string {
  if (heading && !usedTags.has(heading)) {
    return heading
  }
  const hit = FOCUS_THEMES.find((theme) => theme.re.test(text) && !usedTags.has(theme.tag))
  if (hit) {
    return hit.tag
  }
  return FALLBACK_TAGS[idx] ?? FALLBACK_TAGS[0] ?? heading
}

function _stageOf(art: CandidateArt, needPrereq: boolean): StepStage {
  if (needPrereq && (art.prereqHit || INTRO_RE.test(art.title))) {
    return STEP_STAGE.PREREQ
  }
  if (DEEP_RE.test(art.title) || DEEP_RE.test(art.summary)) {
    return STEP_STAGE.DEEP
  }
  return STEP_STAGE.CORE
}

function _stageRank(stage: StepStage): number {
  if (stage === STEP_STAGE.PREREQ) { return STAGE_PREREQ_W }
  if (stage === STEP_STAGE.CORE) { return STAGE_CORE_W }
  return STAGE_DEEP_W
}

function _reasonOf(stage: StepStage, topic: string, isWeb: boolean): string {
  const from = isWeb ? FROM_WEB : FROM_RSS
  if (stage === STEP_STAGE.PREREQ) { return `${from} · 先补齐「${topic}」前置概念` }
  if (stage === STEP_STAGE.DEEP) { return `${from} · 架构与生产级深度延展` }
  return `${from} · 建立「${topic}」核心主干`
}

function _paraScore(text: string, keys: readonly string[], heading: string): number {
  const hay = `${heading} ${text}`.toLowerCase()
  let hit = heading ? BODY_SCORE : 0
  for (const key of keys) {
    if (hay.includes(key)) {
      hit += PARA_KEY_SCORE
    }
  }
  return hit
}

function _clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, SPACE).trim()
  if (clean.length <= max) {
    return clean
  }
  return `${clean.slice(0, max - 1)}${ELLIPSIS}`
}
