import { SRS_GRADE } from '@easy-rss/shared'
import type { CardStats, CardTarget, SrsGrade } from '@easy-rss/shared'

const COMMIT_PX = 56
const FULL_PX = 70
const ROT_DIV = 24
const MAX_DEG = 6
const FULL_PCT = 100
const EVEN_MOD = 2
const CASE_GLOBAL = 'gi'
const PIPE = '|'
const ESC_RE = /[.*+?^${}()|[\]\\]/g
const ESC_OUT = '\\$&'
const HEAD_WORD_RE = /^\w/
const TAIL_WORD_RE = /\w$/
const BOUNDARY = '\\b'

export const DRAG_DEAD_PX = 7

export const REVIEW_STAGE = Object.freeze({
  WAIT: 'wait',
  CARD: 'card',
  DONE: 'done',
  EMPTY: 'empty',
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
  readonly primary: boolean
}

export interface DragPose {
  readonly dx: number
  readonly dy: number
  readonly angle: number
  readonly ratio: number
  readonly grade: SrsGrade
  readonly commit: boolean
}

export const GRADE_LIST: readonly GradeMeta[] = Object.freeze([
  { grade: SRS_GRADE.AGAIN, keycap: '1', label: 'Again', primary: false },
  { grade: SRS_GRADE.HARD, keycap: '2', label: 'Hard', primary: false },
  { grade: SRS_GRADE.GOOD, keycap: '3', label: 'Good', primary: true },
  { grade: SRS_GRADE.EASY, keycap: '4', label: 'Easy', primary: false },
])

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

export function evalDrag(dx: number, _dy = 0): DragPose {
  const dist = Math.abs(dx)
  return {
    dx,
    dy: 0,
    angle: _clamp(dx / ROT_DIV, -MAX_DEG, MAX_DEG),
    ratio: _clamp(dist / FULL_PX, 0, 1),
    grade: dx < 0 ? SRS_GRADE.AGAIN : SRS_GRADE.GOOD,
    commit: dist >= COMMIT_PX,
  }
}

export function reviewStage(
  loaded: boolean,
  stats: CardStats | null,
  count: number,
): ReviewStage {
  if (count > 0) {
    return REVIEW_STAGE.CARD
  }
  if (!loaded) {
    return REVIEW_STAGE.WAIT
  }
  if (!stats || stats.total === 0) {
    return REVIEW_STAGE.EMPTY
  }
  return REVIEW_STAGE.DONE
}

export function reviewPct(stats: CardStats | null, remCount: number): number {
  if (!stats || stats.total === 0) {
    return 0
  }
  if (remCount === 0) {
    return FULL_PCT
  }
  const sum = stats.doneToday + remCount
  if (sum <= 0) {
    return 0
  }
  return Math.round((stats.doneToday / sum) * FULL_PCT)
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
