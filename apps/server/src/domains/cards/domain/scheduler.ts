import { SRS_GRADE, WORD_STATE } from '@easy-rss/shared'
import type { GradeNext, SrsGrade, SrsState, WordState } from '@easy-rss/shared'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const MONTH_DAYS = 30
const YEAR_DAYS = 365
const RELEARN_MS = 10 * MINUTE_MS
const EASE_START = 2.5
const EASE_MIN = 1.3
const HARD_RATE = 1.2
const EASY_BONUS = 1.3
const MASTER_DAYS = 21

// 每档评分对 ease 的增减（SM-2 风格）
const EASE_DELTA: Readonly<Record<SrsGrade, number>> = Object.freeze({
  again: -0.2,
  hard: -0.15,
  good: 0,
  easy: 0.15,
})

type PassGrade = Exclude<SrsGrade, typeof SRS_GRADE.AGAIN>
type DayPlan = Readonly<Record<PassGrade, number>>

// 新卡或刚遗忘的卡（interval < 1 天）首次答对后的间隔天数
const FIRST_DAYS: DayPlan = Object.freeze({
  hard: 1,
  good: 3,
  easy: 9,
})

export function newSrs(now: number): SrsState {
  return {
    dueAt: now,
    interval: 0,
    ease: EASE_START,
    reps: 0,
    lapses: 0,
    stability: 0,
    lastAt: null,
  }
}

// again 进 10 分钟学习步并记一次遗忘；其余三档按天推进，stability 与 interval 同为天数
export function gradeSrs(srs: SrsState, grade: SrsGrade, now: number): SrsState {
  const ease = Math.max(EASE_MIN, srs.ease + EASE_DELTA[grade])
  const base: SrsState = { ...srs, ease, reps: srs.reps + 1, lastAt: now }
  if (grade === SRS_GRADE.AGAIN) {
    return {
      ...base,
      dueAt: now + RELEARN_MS,
      interval: 0,
      stability: 0,
      lapses: srs.lapses + 1,
    }
  }
  const days = _planDays(srs)[grade]
  return { ...base, dueAt: now + days * DAY_MS, interval: days, stability: days }
}

export function previewNext(srs: SrsState, now: number): GradeNext {
  return {
    again: _spanLabel(gradeSrs(srs, SRS_GRADE.AGAIN, now).dueAt - now),
    hard: _spanLabel(gradeSrs(srs, SRS_GRADE.HARD, now).dueAt - now),
    good: _spanLabel(gradeSrs(srs, SRS_GRADE.GOOD, now).dueAt - now),
    easy: _spanLabel(gradeSrs(srs, SRS_GRADE.EASY, now).dueAt - now),
  }
}

// 词状态：间隔 ≥ 21 天算掌握；复习过且到期时间早于今天结束算今日到期；新卡与其余都算学习中
export function wordState(srs: SrsState, dayEnd: number): WordState {
  if (srs.interval >= MASTER_DAYS) {
    return WORD_STATE.MASTERED
  }
  return srs.reps > 0 && srs.dueAt < dayEnd ? WORD_STATE.DUE : WORD_STATE.LEARNING
}

function _planDays(srs: SrsState): DayPlan {
  if (srs.interval < 1) {
    return FIRST_DAYS
  }
  const hard = Math.max(srs.interval + 1, Math.round(srs.interval * HARD_RATE))
  const good = Math.max(hard + 1, Math.round(srs.interval * srs.ease))
  const easy = Math.max(good + 1, Math.round(srs.interval * srs.ease * EASY_BONUS))
  return { hard, good, easy }
}

function _spanLabel(ms: number): string {
  if (ms < HOUR_MS) {
    return `${Math.max(1, Math.round(ms / MINUTE_MS))}m`
  }
  if (ms < DAY_MS) {
    return `${Math.round(ms / HOUR_MS)}h`
  }
  const days = ms / DAY_MS
  if (days < MONTH_DAYS) {
    return `${Math.round(days)}d`
  }
  if (days < YEAR_DAYS) {
    return `${Math.round(days / MONTH_DAYS)}mo`
  }
  return `${Math.round(days / YEAR_DAYS)}y`
}
