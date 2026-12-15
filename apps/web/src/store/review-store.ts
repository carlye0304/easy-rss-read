import type { Card, CardPeek, CardStats, SrsGrade } from '@easy-rss/shared'
import { fetchCards, fetchPeek, gradeCard, undoGrade } from '@/api/study'
import { initRound } from '@/domain/review'
import { createStore, useStore } from '@/store/core'

const UNDO_MS = 4000
const PULSE_MS = 640

export interface UndoRate {
  readonly card: Card
  readonly peekOpen: boolean
  readonly seq: number
}

export interface ReviewSnap {
  readonly stats: CardStats | null
  readonly deckStats: CardStats | null
  readonly deckId: string | null
  readonly queue: readonly Card[]
  readonly loaded: boolean
  readonly doneCount: number
  readonly baseTotal: number
  readonly revealed: boolean
  readonly peekOpen: boolean
  readonly peeks: Readonly<Record<string, CardPeek>>
  readonly lastUndo: UndoRate | null
  readonly pulseId: string | null
}

export const reviewStore = createStore<ReviewSnap>({
  stats: null,
  deckStats: null,
  deckId: null,
  queue: [],
  loaded: false,
  doneCount: 0,
  baseTotal: 0,
  revealed: false,
  peekOpen: false,
  peeks: {},
  lastUndo: null,
  pulseId: null,
})

let deckSeq = 0
let undoSeq = 0
let undoTimer: ReturnType<typeof setTimeout> | undefined
let pulseTimer: ReturnType<typeof setTimeout> | undefined
let gradeChain: Promise<void> = Promise.resolve()

export function useReview(): ReviewSnap {
  return useStore(reviewStore)
}

// 刷新全局到期统计（供顶栏房间胶囊角标读取）
export async function loadReview(): Promise<void> {
  try {
    const list = await fetchCards({ due: true })
    const { cards: _cards, ...stats } = list
    reviewStore.set({ stats })
  } catch {
    // 离线或失败时保持已有全局统计
  }
}

export function applyStats(stats: CardStats): void {
  const snap = reviewStore.get()
  const deckStats = snap.deckId === null ? stats : snap.deckStats
  reviewStore.set({ stats, deckStats })
}

export async function loadDeck(boardId: string | null): Promise<void> {
  _clearTimers()
  deckSeq += 1
  const seq = deckSeq
  reviewStore.set({
    deckId: boardId,
    loaded: false,
    revealed: false,
    peekOpen: false,
    lastUndo: null,
    pulseId: null,
  })
  try {
    const list = await fetchCards({ due: true, boardId })
    if (seq !== deckSeq) {
      return
    }
    const { cards, ...curStats } = list
    const round = initRound(boardId, curStats, cards.length)
    reviewStore.set({
      queue: cards,
      deckStats: curStats,
      doneCount: round.done,
      baseTotal: round.total,
      loaded: true,
      ...(boardId === null ? { stats: curStats } : {}),
    })
    if (boardId !== null && reviewStore.get().stats === null) {
      void loadReview()
    }
  } catch {
    if (seq === deckSeq) {
      reviewStore.set({ loaded: true })
    }
  }
}

export function revealCard(): void {
  const snap = reviewStore.get()
  if (snap.queue.length > 0 && !snap.revealed) {
    reviewStore.set({ revealed: true })
  }
}

export function rateCurrent(grade: SrsGrade): void {
  const snap = reviewStore.get()
  const card = snap.queue[0]
  if (!card || !snap.revealed) {
    return
  }
  clearTimeout(undoTimer)
  undoSeq += 1
  const undo: UndoRate = { card, peekOpen: snap.peekOpen, seq: undoSeq }
  const nextQueue = snap.queue.slice(1)
  reviewStore.set({
    queue: nextQueue,
    doneCount: snap.doneCount + 1,
    revealed: false,
    peekOpen: false,
    lastUndo: undo,
    pulseId: null,
  })
  undoTimer = setTimeout(() => {
    if (reviewStore.get().lastUndo?.seq === undo.seq) {
      reviewStore.set({ lastUndo: null })
    }
  }, UNDO_MS)
  _enqueueGrade(card.id, grade, snap.deckId, nextQueue.length === 0)
}

export function undoLastRate(): void {
  const snap = reviewStore.get()
  const last = snap.lastUndo
  if (!last) {
    return
  }
  clearTimeout(undoTimer)
  const rest = snap.queue.filter((item) => item.id !== last.card.id)
  reviewStore.set({
    queue: [last.card, ...rest],
    doneCount: Math.max(0, snap.doneCount - 1),
    revealed: true,
    peekOpen: last.peekOpen,
    lastUndo: null,
  })
  _pulseRestored(last.card.id)
  _enqueueUndo(last.card.id)
}

export function togglePeek(): void {
  const snap = reviewStore.get()
  const card = snap.queue[0]
  if (!card) {
    return
  }
  const nextOpen = !snap.peekOpen
  reviewStore.set({ peekOpen: nextOpen })
  if (nextOpen && !snap.peeks[card.id]) {
    void _loadCardPeek(card)
  }
}

export function closePeek(): void {
  if (reviewStore.get().peekOpen) {
    reviewStore.set({ peekOpen: false })
  }
}

export function endSession(): void {
  _clearTimers()
  reviewStore.set({
    revealed: false,
    peekOpen: false,
    lastUndo: null,
    pulseId: null,
  })
}

function _enqueueGrade(
  cardId: string,
  grade: SrsGrade,
  deckId: string | null,
  finished: boolean,
): void {
  gradeChain = gradeChain.then(async () => {
    const out = await gradeCard(cardId, grade)
    applyStats(out.stats)
    if (finished && deckId !== null && reviewStore.get().deckId === deckId) {
      await _syncDeckStats(deckId)
    }
  }).catch(() => {
    void loadDeck(reviewStore.get().deckId)
  })
}

function _enqueueUndo(cardId: string): void {
  gradeChain = gradeChain.then(async () => {
    const out = await undoGrade(cardId)
    applyStats(out.stats)
    const queue = reviewStore.get().queue.map((item) => (
      item.id === out.card.id ? out.card : item
    ))
    reviewStore.set({ queue })
  }).catch(() => {
    void loadDeck(reviewStore.get().deckId)
  })
}

async function _syncDeckStats(boardId: string): Promise<void> {
  const list = await fetchCards({ due: true, boardId })
  if (reviewStore.get().deckId === boardId) {
    const { cards: _cards, ...deckStats } = list
    reviewStore.set({ deckStats })
  }
}

async function _loadCardPeek(card: Card): Promise<void> {
  try {
    const peek = await fetchPeek(card.id)
    const peeks = { ...reviewStore.get().peeks, [card.id]: peek }
    reviewStore.set({ peeks })
  } catch {
    const fallback: CardPeek = {
      before: '',
      sentence: card.text,
      after: '',
      title: card.title,
      feedTitle: card.feedTitle,
      color: card.color,
    }
    const peeks = { ...reviewStore.get().peeks, [card.id]: fallback }
    reviewStore.set({ peeks })
  }
}

function _pulseRestored(cardId: string): void {
  clearTimeout(pulseTimer)
  reviewStore.set({ pulseId: cardId })
  pulseTimer = setTimeout(() => {
    if (reviewStore.get().pulseId === cardId) {
      reviewStore.set({ pulseId: null })
    }
  }, PULSE_MS)
}

function _clearTimers(): void {
  clearTimeout(undoTimer)
  clearTimeout(pulseTimer)
}
