import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SRS_GRADE, WORD_STATE } from '@easy-rss/shared'
import type { CardTarget } from '@easy-rss/shared'
import {
  cardMarks,
  findCard,
  getCard,
  listCards,
  readStats,
  wordCards,
} from '@/domains/cards/application/cards'
import { reviewCard } from '@/domains/cards/application/review'
import { dropCard, dropTarget, saveCard } from '@/domains/cards/application/save'
import type { CardDraft } from '@/domains/cards/application/save'
import { closeDb } from '@/infra/db'

const NOW = new Date(2026, 0, 15, 9, 0).getTime()
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

function target(word: string, lemma = word): CardTarget {
  return { word, lemma, ipa: '', pos: 'n.', meaning: `meaning of ${lemma}` }
}

function draft(sid: string | null, word: string | null, articleId: string | null = 'a1'): CardDraft {
  return {
    articleId,
    pid: 'p1',
    sid,
    text: `Sentence ${sid ?? 'free'} with a word.`,
    trans: '译文',
    target: word ? target(word) : null,
    title: 'Article One',
    feedTitle: 'Feed',
    color: '#336699',
  }
}

describe('cards application', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
  })

  afterEach(() => {
    closeDb()
  })

  it('merges target words into one card per sentence', () => {
    const first = saveCard(draft('s1', 'proxy'), NOW)
    expect(first.merged).toBe(false)
    expect(first.card.next).toEqual({ again: '10m', hard: '1d', good: '3d', easy: '9d' })
    const second = saveCard(draft('s1', 'latency'), NOW)
    expect(second.merged).toBe(true)
    expect(second.card.id).toBe(first.card.id)
    expect(second.card.targets.map((item) => item.lemma)).toEqual(['proxy', 'latency'])
    const third = saveCard({ ...draft('s1', null), target: target('Proxies', 'proxy') }, NOW)
    expect(third.card.targets).toHaveLength(2)
    expect(third.stats.total).toBe(1)
    expect(saveCard(draft(null, 'proxy'), NOW).merged).toBe(false)
    expect(saveCard(draft(null, 'proxy'), NOW).stats.total).toBe(3)
  })

  it('drops single targets and removes the card with the last one', () => {
    const { card } = saveCard(draft('s1', 'proxy'), NOW)
    saveCard(draft('s1', 'latency'), NOW)
    const kept = dropTarget(card.id, 'PROXY', NOW)
    expect(kept.card?.targets.map((item) => item.lemma)).toEqual(['latency'])
    const gone = dropTarget(card.id, 'latency', NOW)
    expect(gone.card).toBeNull()
    expect(gone.stats.total).toBe(0)
    expect(() => getCard(card.id, NOW)).toThrow()
    const other = saveCard(draft('s2', 'cache'), NOW)
    expect(dropCard(other.card.id, NOW)).toMatchObject({ id: other.card.id, card: null })
  })

  it('builds the queue: due reviews by dueAt, then up to 20 new cards a day', () => {
    for (let i = 0; i < 25; i++) {
      saveCard(draft(`s${i}`, `w${i}`), NOW + i)
    }
    const start = listCards({ due: true, limit: 100, now: NOW + DAY / 24 })
    expect(start.cards).toHaveLength(20)
    expect(start.dueCount).toBe(20)
    const [a, b] = start.cards
    if (!a || !b) {
      throw new Error('queue empty')
    }
    const t1 = NOW + DAY / 24
    reviewCard(a.id, SRS_GRADE.GOOD, t1)
    const out = reviewCard(b.id, SRS_GRADE.AGAIN, t1)
    expect(out.card.srs.dueAt).toBe(t1 + 10 * MINUTE)
    expect(out.stats).toMatchObject({ doneToday: 2, newToday: 2, total: 25 })
    expect(out.stats.nextDueAt).toBe(t1 + 10 * MINUTE)
    const later = listCards({ due: true, limit: 100, now: t1 + 11 * MINUTE })
    expect(later.cards[0]?.id).toBe(b.id)
    expect(later.cards).toHaveLength(1 + 18)
    expect(later.dueCount).toBe(19)
    expect(listCards({ due: true, limit: 5, now: t1 + 11 * MINUTE }).cards).toHaveLength(5)
    expect(listCards({ due: false, limit: 100, now: t1 }).cards).toHaveLength(25)
  })

  it('counts doneToday from local midnight', () => {
    const { card } = saveCard(draft('s1', 'proxy'), NOW)
    const lateNight = new Date(2026, 0, 15, 23, 30).getTime()
    reviewCard(card.id, SRS_GRADE.GOOD, lateNight)
    expect(readStats(lateNight).doneToday).toBe(1)
    const nextMorning = new Date(2026, 0, 16, 0, 30).getTime()
    expect(readStats(nextMorning)).toMatchObject({ doneToday: 0, newToday: 0, dueCount: 0 })
  })

  it('reports word states, card marks and the bubble card id', () => {
    const one = saveCard(draft('s1', 'proxy'), NOW).card
    const two = saveCard(draft('s2', 'latency'), NOW).card
    const three = saveCard(draft('s9', 'proxy', 'a2'), NOW + 1).card
    expect(wordCards(NOW).get('proxy')).toMatchObject({ cardId: one.id, state: WORD_STATE.LEARNING })
    reviewCard(one.id, SRS_GRADE.AGAIN, NOW)
    reviewCard(three.id, SRS_GRADE.GOOD, NOW)
    expect(wordCards(NOW).get('proxy')).toMatchObject({ cardId: one.id, state: WORD_STATE.DUE })
    reviewCard(two.id, SRS_GRADE.EASY, NOW)
    const t2 = NOW + 10 * DAY
    reviewCard(two.id, SRS_GRADE.EASY, t2)
    expect(wordCards(t2).get('latency')).toMatchObject({ cardId: two.id, state: WORD_STATE.MASTERED })
    reviewCard(one.id, SRS_GRADE.GOOD, NOW)
    expect(wordCards(NOW).get('proxy')?.state).toBe(WORD_STATE.LEARNING)
    expect(cardMarks('a1')).toEqual([
      { sid: 's1', cardId: one.id, lemmas: ['proxy'] },
      { sid: 's2', cardId: two.id, lemmas: ['latency'] },
    ])
    expect(findCard({ lemma: 'proxy', articleId: 'a2', sid: 's9' })).toBe(three.id)
    expect(findCard({ lemma: 'proxy' })).toBe(one.id)
    expect(findCard({ lemma: 'missing' })).toBeNull()
  })
})
