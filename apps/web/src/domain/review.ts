import { SRS_GRADE } from '@easy-rss/shared'
import type { Board, CardStats, CardTarget, SrsGrade } from '@easy-rss/shared'

const SWIPE_PX = 64
const FULL_PX = 80
const ROT_DIV = 28
const MAX_DEG = 11
const FULL_PCT = 100
const EVEN_MOD = 2
const CASE_GLOBAL = 'gi'
const PIPE = '|'
const GLOSS_SEP = ' '
const ESC_RE = /[.*+?^${}()|[\]\\]/g
const ESC_OUT = '\\$&'
const HEAD_WORD_RE = /^\w/
const TAIL_WORD_RE = /\w$/
const BOUNDARY = '\\b'

export const DRAG_DEAD_PX = 6

export const REVIEW_STAGE = Object.freeze({
  WAIT: 'wait',
  CARD: 'card',
  DONE: 'done',
} as const)

export type ReviewStage = (typeof REVIEW_STAGE)[keyof typeof REVIEW_STAGE]

export interface SentPart {
  readonly text: string
  readonly hit: boolean
}

export interface GradeMeta {
  readonly grade: SrsGrade
  readonly keycap: string
  readonly label: string
  readonly tone: string
  readonly primary: boolean
}

export interface GradeVector {
  readonly xPct: number
  readonly yPct: number
  readonly deg: number
}

export interface DragPose {
  readonly dx: number
  readonly dy: number
  readonly angle: number
  readonly ratio: number
  readonly grade: SrsGrade
  readonly commit: boolean
}

export interface RoundCount {
  readonly done: number
  readonly total: number
  readonly pct: number
}

export const GRADE_LIST: readonly GradeMeta[] = Object.freeze([
  {
    grade: SRS_GRADE.AGAIN,
    keycap: '1',
    label: 'Again',
    tone: 'var(--r1)',
    primary: false,
  },
  {
    grade: SRS_GRADE.HARD,
    keycap: '2',
    label: 'Hard',
    tone: 'var(--r2)',
    primary: false,
  },
  {
    grade: SRS_GRADE.GOOD,
    keycap: '3',
    label: 'Good',
    tone: 'var(--r3)',
    primary: true,
  },
  {
    grade: SRS_GRADE.EASY,
    keycap: '4',
    label: 'Easy',
    tone: 'var(--r4)',
    primary: false,
  },
])

export const GRADE_FLY: Readonly<Record<SrsGrade, GradeVector>> = Object.freeze({
  [SRS_GRADE.AGAIN]: { xPct: -90, yPct: -8, deg: -11 },
  [SRS_GRADE.HARD]: { xPct: -45, yPct: 12, deg: -11 },
  [SRS_GRADE.GOOD]: { xPct: 90, yPct: -8, deg: 11 },
  [SRS_GRADE.EASY]: { xPct: 90, yPct: -35, deg: 11 },
})

const GRADE_BY_KEY: ReadonlyMap<string, SrsGrade> = new Map(
  GRADE_LIST.map((item) => [item.keycap, item.grade]),
)

export function gradeForKey(key: string): SrsGrade | null {
  return GRADE_BY_KEY.get(key) ?? null
}

// 在原句中忽略大小写标出所有目标词，长短语优先匹配避免被短词拆碎
export function markTargets(
  text: string,
  targets: readonly CardTarget[],
): readonly SentPart[] {
  const words = _uniqueWords(targets)
  if (!text || words.length === 0) {
    return [{ text, hit: false }]
  }
  const joined = words.map(_wordPattern).join(PIPE)
  const parts = text.split(new RegExp(`(${joined})`, CASE_GLOBAL))
  const out: SentPart[] = []
  for (let idx = 0; idx < parts.length; idx += 1) {
    const piece = parts[idx]
    if (piece) {
      out.push({ text: piece, hit: idx % EVEN_MOD === 1 })
    }
  }
  return out
}

export function glossText(target: CardTarget): string {
  const pos = target.pos.trim()
  const mean = target.meaning.trim()
  if (pos && mean) {
    return `${pos}${GLOSS_SEP}${mean}`
  }
  return pos || mean
}

export function evalDrag(dx: number, _dy = 0): DragPose {
  const dist = Math.abs(dx)
  return {
    dx,
    dy: 0,
    angle: _clamp(dx / ROT_DIV, -MAX_DEG, MAX_DEG),
    ratio: _clamp(dist / FULL_PX, 0, 1),
    grade: dx < 0 ? SRS_GRADE.AGAIN : SRS_GRADE.GOOD,
    commit: dist > SWIPE_PX,
  }
}

export function reviewStage(loaded: boolean, count: number): ReviewStage {
  if (count > 0) {
    return REVIEW_STAGE.CARD
  }
  if (!loaded) {
    return REVIEW_STAGE.WAIT
  }
  return REVIEW_STAGE.DONE
}

// 计算本轮初始已完成数与固定基数：全部牌组计入今日已完成，单学习集从 0 起算本组到期轮次
export function initRound(
  deckId: string | null,
  stats: CardStats,
  dueLen: number,
): RoundCount {
  const done = deckId === null ? stats.doneToday : 0
  const total = done + dueLen
  return roundProgress(done, total)
}

export function roundProgress(done: number, total: number): RoundCount {
  const safeDone = Math.max(0, done)
  const safeTotal = Math.max(safeDone, total)
  const pct = safeTotal === 0 ? FULL_PCT : Math.round((safeDone / safeTotal) * FULL_PCT)
  return { done: safeDone, total: safeTotal, pct }
}

export function deckSlot(deckId: string | null, boards: readonly Board[]): number {
  if (!deckId) {
    return 0
  }
  const idx = boards.findIndex((item) => item.id === deckId)
  return idx < 0 ? 0 : idx + 1
}

function _uniqueWords(targets: readonly CardTarget[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of targets) {
    const raw = item.word.trim()
    const key = raw.toLowerCase()
    if (raw && !seen.has(key)) {
      seen.add(key)
      out.push(raw)
    }
  }
  return out.sort((left, right) => right.length - left.length)
}

function _wordPattern(word: string): string {
  const esc = word.replace(ESC_RE, ESC_OUT)
  const head = HEAD_WORD_RE.test(word) ? BOUNDARY : ''
  const tail = TAIL_WORD_RE.test(word) ? BOUNDARY : ''
  return `${head}${esc}${tail}`
}

function _clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}
