import { WORD_STATE } from '@easy-rss/shared'
import type { ArtDetail, Card, CardMark, LookupRes, WordMark } from '@easy-rss/shared'
import { CURRENT_BOARD, addNode, fetchBoard } from '@/api/boards'
import { dropTarget, lookupWord, saveCard } from '@/api/study'
import { findSentHit, indexNodeHits } from '@/domain/studio/split'
import { findCardMark } from '@/domain/words'
import { SIDE_MODE, appStore, openReview, setSide } from '@/store/app-store'
import { applyView, boardStore, reloadBoard, revealNode } from '@/store/board-store'
import { bumpCardBadge, flashSweep, readerStore } from '@/store/reader-store'
import type { BubbleBox } from '@/store/reader-store'
import { applyStats } from '@/store/review-store'
import { FLY_KIND, flyFromSent } from '@/util/fly'

const REVIEW_FLY_SEL = '[data-fly="review"]'
const ROOMS_SEL = '.rooms'
const SHEET_SEL = '.studio-sheet'
const DEFAULT_HUE = 'yellow'

export interface LookInput {
  readonly word: string
  readonly sid: string
  readonly pid: string
  readonly sentence: string
  readonly box: BubbleBox
}

let lookSeq = 0

export async function lookupAt(input: LookInput): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  lookSeq += 1
  const seq = lookSeq
  const prev = readerStore.get().look
  const keepInfo = prev?.word.toLowerCase() === input.word.toLowerCase() ? prev.info : null
  readerStore.set({
    look: {
      ...input,
      info: keepInfo,
      loading: true,
    },
  })
  try {
    const info = await lookupWord({
      word: input.word,
      sentence: input.sentence,
      articleId: detail.id,
      sid: input.sid,
    })
    if (seq !== lookSeq) {
      return
    }
    _applyLookRes(input.word, info)
  } catch {
    if (seq === lookSeq) {
      const cur = readerStore.get().look
      if (cur) {
        readerStore.set({ look: { ...cur, loading: false } })
      }
    }
  }
}

export function closeLook(): void {
  lookSeq += 1
  readerStore.set({ look: null })
}

export async function toggleCardAt(sid: string, word?: string): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  if (await _tryHandleSaved(detail, sid, word)) {
    return
  }
  const saved = await saveCard({ articleId: detail.id, sid, word })
  applyStats(saved.stats)
  _mergeSavedCard(saved.card, sid)
  if (!saved.merged) {
    flyFromSent({
      sid,
      toSel: REVIEW_FLY_SEL,
      fallbackSel: ROOMS_SEL,
      color: detail.color,
      kind: FLY_KIND.CARD,
      onDone: bumpCardBadge,
    })
  }
}

export async function toggleExcerptAt(
  pid: string,
  sid: string,
  customText?: string,
): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  const boardId = _activeBoardId()
  const clean = customText?.trim()
  if (!clean) {
    const existing = _findSavedHit(detail, boardId, pid, sid)
    if (existing) {
      if (appStore.get().side !== SIDE_MODE.MAP) {
        setSide(SIDE_MODE.MAP)
      }
      revealNode(existing.nodeId)
      return
    }
  }
  if (appStore.get().side !== SIDE_MODE.MAP) {
    setSide(SIDE_MODE.MAP)
  }
  await _createExcerpt(detail, boardId, pid, sid, clean)
}

function _applyLookRes(rawWord: string, info: LookupRes): void {
  const cur = readerStore.get()
  if (cur.look) {
    readerStore.set({ look: { ...cur.look, info, loading: false } })
  }
  if (!cur.detail) {
    return
  }
  const lower = rawWord.toLowerCase()
  const hit = cur.detail.words.some((mark) => mark.word.toLowerCase() === lower)
  if (hit) {
    return
  }
  const mark: WordMark = {
    word: lower,
    lemma: info.lemma.toLowerCase(),
    state: info.state,
    cardId: info.cardId,
    stability: 0,
  }
  readerStore.set({
    detail: { ...cur.detail, words: [...cur.detail.words, mark] },
  })
}

function _mergeSavedCard(card: Card, sid: string): void {
  const cur = readerStore.get()
  if (!cur.detail) {
    return
  }
  const lemmas = card.targets.map((item) => item.lemma.toLowerCase())
  const cardMark: CardMark = { sid, cardId: card.id, lemmas }
  const cards = [
    ...cur.detail.cards.filter((item) => item.sid !== sid),
    cardMark,
  ]
  const words = _patchCardWords(cur.detail.words, card)
  const look = cur.look?.sid === sid && cur.look.info
    ? {
      ...cur.look,
      info: { ...cur.look.info, cardId: card.id, state: WORD_STATE.LEARNING },
    }
    : cur.look
  readerStore.set({
    detail: { ...cur.detail, cards, words },
    look,
  })
}

function _patchCardWords(
  words: readonly WordMark[],
  card: Card,
): WordMark[] {
  const map = new Map(words.map((item) => [item.word.toLowerCase(), item]))
  for (const target of card.targets) {
    const key = target.word.toLowerCase()
    map.set(key, {
      word: key,
      lemma: target.lemma.toLowerCase(),
      state: WORD_STATE.LEARNING,
      cardId: card.id,
      stability: card.srs.stability,
    })
  }
  return [...map.values()]
}

async function _dropWordMark(
  detail: ArtDetail,
  cardId: string,
  lemma: string,
  sid: string,
): Promise<void> {
  const out = await dropTarget(cardId, lemma)
  applyStats(out.stats)
  const cur = readerStore.get().detail
  if (cur?.id !== detail.id) {
    return
  }
  const cards = out.card
    ? cur.cards.map((item) => (
      item.sid === sid
        ? { ...item, lemmas: out.card?.targets.map((t) => t.lemma.toLowerCase()) ?? [] }
        : item
    ))
    : cur.cards.filter((item) => item.sid !== sid)
  const words = cur.words.map((mark) => (
    mark.lemma.toLowerCase() === lemma
      ? { ...mark, state: WORD_STATE.LOOKED, cardId: null }
      : mark
  ))
  const look = readerStore.get().look
  const nextLook = look?.info
    ? { ...look, info: { ...look.info, cardId: null, state: WORD_STATE.LOOKED } }
    : look
  readerStore.set({ detail: { ...cur, cards, words }, look: nextLook })
}

async function _createExcerpt(
  detail: ArtDetail,
  boardId: string | null,
  pid: string,
  sid: string,
  customText?: string,
): Promise<void> {
  flashSweep(sid)
  const parentId = boardStore.get().mountId ?? undefined
  const saved = await addNode(boardId ?? CURRENT_BOARD, {
    anchor: { articleId: detail.id, pid, sid },
    text: customText || undefined,
    parentId,
  })
  const cur = readerStore.get().detail
  if (cur?.id === detail.id) {
    const item = {
      pid,
      sid,
      nodeId: saved.node.id,
      boardId: saved.board.id,
      color: saved.node.tagColor || saved.board.color,
    }
    readerStore.set({
      detail: { ...cur, excerpts: [...cur.excerpts, item] },
    })
  }
  const view = await fetchBoard(saved.board.id).catch(() => null)
  if (view) {
    applyView(view)
  } else {
    void reloadBoard()
  }
  revealNode(saved.node.id)
  flyFromSent({
    sid,
    toSel: `[data-node-id="${saved.node.id}"]`,
    fallbackSel: SHEET_SEL,
    color: detail.color,
    kind: FLY_KIND.DOT,
  })
}

async function _tryHandleSaved(
  detail: ArtDetail,
  sid: string,
  word: string | undefined,
): Promise<boolean> {
  const existing = findCardMark(detail.cards, sid)
  if (!existing) {
    return false
  }
  if (!word) {
    openReview(appStore.get().route.boardId)
    return true
  }
  const lemma = readerStore.get().look?.info?.lemma.toLowerCase()
  if (lemma && existing.lemmas.includes(lemma)) {
    await _dropWordMark(detail, existing.cardId, lemma, sid)
    return true
  }
  return false
}

function _activeBoardId(): string | null {
  const snap = boardStore.get()
  return snap.view?.board.id ?? snap.board?.id ?? appStore.get().prefs.boardId
}

function _findSavedHit(
  detail: ArtDetail,
  boardId: string | null,
  pid: string,
  sid: string,
): { readonly nodeId: string } | null {
  const snap = boardStore.get()
  const hits = indexNodeHits(snap.view?.nodes ?? [], detail.id, snap.board?.color ?? DEFAULT_HUE)
  return findSentHit(hits, detail.excerpts, boardId, { pid, sid })
}
