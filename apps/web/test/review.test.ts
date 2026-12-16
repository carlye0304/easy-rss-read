import { describe, expect, it } from 'vitest'
import { SRS_GRADE } from '@easy-rss/shared'
import type { Board, CardStats } from '@easy-rss/shared'
import {
  GRADE_FLY,
  GRADE_LIST,
  REVIEW_STAGE,
  deckSlot,
  evalDrag,
  glossText,
  gradeForKey,
  initRound,
  markTargets,
  reviewStage,
  roundProgress,
} from '@/domain/review'

const SAMPLE_STATS: CardStats = {
  dueCount: 9,
  doneToday: 3,
  newToday: 2,
  total: 12,
  nextDueAt: 1_702_629_000_000,
}

const SAMPLE_BOARDS: readonly Board[] = [
  {
    id: 'b1',
    name: 'Machine Minds',
    color: 'green',
    nodeCount: 15,
    artCount: 3,
    createdAt: 1,
    updatedAt: 2,
  },
  {
    id: 'b2',
    name: 'Field Notes',
    color: 'yellow',
    nodeCount: 8,
    artCount: 2,
    createdAt: 1,
    updatedAt: 2,
  },
]

describe('review domain', () => {
  it('highlights longest target phrases first and formats target glosses', () => {
    const parts = markTargets('They take off before we take notes.', [
      { word: 'take', lemma: 'take', ipa: '', pos: 'v.', meaning: '拿' },
      { word: 'take off', lemma: 'take off', ipa: '', pos: 'phr.', meaning: '起飞' },
    ])
    const hits = parts.filter((item) => item.hit).map((item) => item.text)
    expect(hits).toEqual(['take off', 'take'])
    expect(glossText({ word: 'cue', lemma: 'cue', ipa: '/kjuː/', pos: 'n.', meaning: '线索' })).toBe('n. 线索')
    expect(glossText({ word: 'cue', lemma: 'cue', ipa: '', pos: '', meaning: '线索' })).toBe('线索')
  })

  it('maps 1-4 keys, directional fly vectors, and >64px mobile swipe threshold', () => {
    expect(GRADE_LIST).toHaveLength(4)
    expect(gradeForKey('1')).toBe(SRS_GRADE.AGAIN)
    expect(gradeForKey('2')).toBe(SRS_GRADE.HARD)
    expect(gradeForKey('3')).toBe(SRS_GRADE.GOOD)
    expect(gradeForKey('4')).toBe(SRS_GRADE.EASY)
    expect(gradeForKey('5')).toBeNull()

    expect(GRADE_FLY[SRS_GRADE.AGAIN].xPct).toBeLessThan(0)
    expect(GRADE_FLY[SRS_GRADE.GOOD].xPct).toBeGreaterThan(0)
    expect(GRADE_FLY[SRS_GRADE.EASY].yPct).toBe(-35)

    expect(evalDrag(64).commit).toBe(false)
    expect(evalDrag(65).commit).toBe(true)
    expect(evalDrag(65).grade).toBe(SRS_GRADE.GOOD)
    expect(evalDrag(-72).commit).toBe(true)
    expect(evalDrag(-72).grade).toBe(SRS_GRADE.AGAIN)
  })

  it('keeps round baseline total stable across All decks and filtered study set decks', () => {
    const allRound = initRound(null, SAMPLE_STATS, 9)
    expect(allRound).toEqual({ done: 3, total: 12, pct: 25 })
    expect(roundProgress(allRound.done + 1, allRound.total)).toEqual({ done: 4, total: 12, pct: 33 })
    expect(roundProgress(12, allRound.total)).toEqual({ done: 12, total: 12, pct: 100 })

    const setRound = initRound('b1', SAMPLE_STATS, 4)
    expect(setRound).toEqual({ done: 0, total: 4, pct: 0 })
    expect(roundProgress(0, 0)).toEqual({ done: 0, total: 0, pct: 100 })

    expect(deckSlot(null, SAMPLE_BOARDS)).toBe(0)
    expect(deckSlot('b1', SAMPLE_BOARDS)).toBe(1)
    expect(deckSlot('b2', SAMPLE_BOARDS)).toBe(2)
    expect(deckSlot('missing', SAMPLE_BOARDS)).toBe(0)

    expect(reviewStage(false, 0)).toBe(REVIEW_STAGE.WAIT)
    expect(reviewStage(false, 2)).toBe(REVIEW_STAGE.CARD)
    expect(reviewStage(true, 0)).toBe(REVIEW_STAGE.DONE)
  })
})
