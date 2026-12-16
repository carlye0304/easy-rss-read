import { describe, expect, it } from 'vitest'
import { SRS_GRADE, WORD_STATE } from '@easy-rss/shared'
import type { SrsState } from '@easy-rss/shared'
import { gradeSrs, newSrs, previewNext, wordState } from '@/domains/cards/domain/scheduler'

const NOW = new Date(2026, 0, 15, 9, 0).getTime()
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

function reviewed(interval: number, ease = 2.5): SrsState {
  return { ...newSrs(NOW), interval, ease, reps: 3, stability: interval, lastAt: NOW - DAY }
}

describe('SRS scheduler', () => {
  it('previews 10m / 1d / 3d / 9d for a new card', () => {
    expect(previewNext(newSrs(NOW), NOW)).toEqual({ again: '10m', hard: '1d', good: '3d', easy: '9d' })
  })

  it('moves a new card by each of the four grades', () => {
    const fresh = newSrs(NOW)
    const again = gradeSrs(fresh, SRS_GRADE.AGAIN, NOW)
    expect(again.dueAt).toBe(NOW + 10 * MINUTE)
    expect(again.interval).toBe(0)
    expect(again.lapses).toBe(1)
    expect(again.reps).toBe(1)
    expect(again.lastAt).toBe(NOW)
    expect(gradeSrs(fresh, SRS_GRADE.HARD, NOW).dueAt).toBe(NOW + DAY)
    const good = gradeSrs(fresh, SRS_GRADE.GOOD, NOW)
    expect(good).toMatchObject({ interval: 3, stability: 3, dueAt: NOW + 3 * DAY, lapses: 0, ease: 2.5 })
    const easy = gradeSrs(fresh, SRS_GRADE.EASY, NOW)
    expect(easy.interval).toBe(9)
    expect(easy.ease).toBeCloseTo(2.65)
  })

  it('grows review intervals with ease and keeps hard < good < easy', () => {
    const srs = reviewed(10)
    expect(gradeSrs(srs, SRS_GRADE.HARD, NOW).interval).toBe(12)
    expect(gradeSrs(srs, SRS_GRADE.GOOD, NOW).interval).toBe(25)
    expect(gradeSrs(srs, SRS_GRADE.EASY, NOW).interval).toBe(33)
    expect(previewNext(srs, NOW)).toEqual({ again: '10m', hard: '12d', good: '25d', easy: '1mo' })
    const low = reviewed(1, 1.3)
    const hard = gradeSrs(low, SRS_GRADE.HARD, NOW).interval
    const good = gradeSrs(low, SRS_GRADE.GOOD, NOW).interval
    const easy = gradeSrs(low, SRS_GRADE.EASY, NOW).interval
    expect(hard).toBeLessThan(good)
    expect(good).toBeLessThan(easy)
  })

  it('formats long spans as months and years', () => {
    expect(previewNext(reviewed(100), NOW).good).toBe('8mo')
    expect(previewNext(reviewed(200), NOW).easy).toBe('2y')
  })

  it('counts lapses and never lets ease drop below 1.3', () => {
    let srs = reviewed(30)
    for (let i = 0; i < 10; i++) {
      srs = gradeSrs(srs, SRS_GRADE.AGAIN, NOW)
    }
    expect(srs.lapses).toBe(10)
    expect(srs.ease).toBe(1.3)
    expect(gradeSrs(srs, SRS_GRADE.HARD, NOW).ease).toBe(1.3)
    expect(srs.interval).toBe(0)
    expect(previewNext(srs, NOW).good).toBe('3d')
  })

  it('derives word state from interval and due time', () => {
    const dayEnd = new Date(2026, 0, 16).getTime()
    expect(wordState(reviewed(21), dayEnd)).toBe(WORD_STATE.MASTERED)
    expect(wordState({ ...reviewed(5), dueAt: dayEnd - 1 }, dayEnd)).toBe(WORD_STATE.DUE)
    expect(wordState({ ...reviewed(5), dueAt: dayEnd + DAY }, dayEnd)).toBe(WORD_STATE.LEARNING)
    expect(wordState(newSrs(NOW), dayEnd)).toBe(WORD_STATE.LEARNING)
  })
})
