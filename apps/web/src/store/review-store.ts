import type { Card, CardStats, SrsGrade } from '@easy-rss/shared'
import { fetchCards, gradeCard } from '@/api/study'
import { createStore, useStore } from '@/store/core'

export interface ReviewSnap {
  readonly stats: CardStats | null
  readonly queue: readonly Card[]
  readonly loaded: boolean
}

export const reviewStore = createStore<ReviewSnap>({
  stats: null,
  queue: [],
  loaded: false,
})

export function useReview(): ReviewSnap {
  return useStore(reviewStore)
}

export async function loadReview(cardId: string | null = null): Promise<void> {
  try {
    const list = await fetchCards(true)
    const { cards, ...stats } = list
    const queue = cardId ? await _withFocusCard(cards, cardId) : cards
    reviewStore.set({ stats, queue, loaded: true })
  } catch {
    reviewStore.set({ loaded: true })
  }
}

export function applyStats(stats: CardStats): void {
  reviewStore.set({ stats })
}

export async function sendGrade(id: string, grade: SrsGrade): Promise<CardStats> {
  const out = await gradeCard(id, grade)
  applyStats(out.stats)
  return out.stats
}

export function shiftQueue(id: string): void {
  const next = reviewStore.get().queue.filter((item) => item.id !== id)
  reviewStore.set({ queue: next })
}

async function _withFocusCard(due: readonly Card[], cardId: string): Promise<readonly Card[]> {
  const hit = due.find((item) => item.id === cardId)
  if (hit) {
    return [hit, ...due.filter((item) => item.id !== cardId)]
  }
  const all = await fetchCards(false)
  const extra = all.cards.find((item) => item.id === cardId)
  return extra ? [extra, ...due] : due
}
