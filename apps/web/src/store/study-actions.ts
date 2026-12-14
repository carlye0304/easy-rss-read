import { VIEW_MODE, WORD_STATE } from '@easy-rss/shared'
import type { ArtDetail, Card, CardMark, LookupRes, WordMark } from '@easy-rss/shared'
import { CURRENT_BOARD, addNode } from '@/api/boards'
import { dropTarget, lookupWord, saveCard } from '@/api/study'
import { ROOT_ROUTE } from '@/domain/route'
import { findCardMark, findExcerpt } from '@/domain/words'
import { appStore, go } from '@/store/app-store'
import { boardStore, pickNode, reloadBoard } from '@/store/board-store'
import { flashTab, readerStore } from '@/store/reader-store'
import type { BubbleBox } from '@/store/reader-store'
import { applyStats } from '@/store/review-store'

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
  const existing = findCardMark(detail.cards, sid)
  const look = readerStore.get().look
  const lemma = look?.info?.lemma.toLowerCase()
  if (word && existing && lemma && existing.lemmas.includes(lemma)) {
    await _dropWordMark(detail, existing.cardId, lemma, sid)
    return
  }
  if (!word && existing) {
    go({ ...ROOT_ROUTE, mode: VIEW_MODE.REVIEW, cardId: existing.cardId })
    return
  }
  const saved = await saveCard({ articleId: detail.id, sid, word })
  applyStats(saved.stats)
  _mergeSavedCard(saved.card, sid)
  flashTab(VIEW_MODE.REVIEW)
}

export async function toggleExcerptAt(pid: string, sid: string): Promise<void> {
  const detail = readerStore.get().detail
  if (!detail) {
    return
  }
  const boardId = boardStore.get().board?.id ?? appStore.get().prefs.boardId
  const existing = findExcerpt(detail.excerpts, pid, sid, boardId)
  if (existing) {
    _focusNode(existing.boardId, existing.nodeId)
    return
  }
  await _createExcerpt(detail.id, pid, sid)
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

const MOBILE_W = 768

function _focusNode(boardId: string, nodeId: string): void {
  pickNode(nodeId)
  if (window.innerWidth < MOBILE_W) {
    go({ ...ROOT_ROUTE, mode: VIEW_MODE.BOARD, boardId, nodeId })
    return
  }
  if (!appStore.get().dock) {
    appStore.set({ dock: true })
  }
  flashTab(VIEW_MODE.BOARD)
}

async function _createExcerpt(artId: string, pid: string, sid: string): Promise<void> {
  const parentId = appStore.get().dock
    ? (boardStore.get().selectedId ?? undefined)
    : undefined
  const saved = await addNode(CURRENT_BOARD, {
    anchor: { articleId: artId, pid, sid },
    parentId,
  })
  const cur = readerStore.get().detail
  if (cur?.id === artId) {
    const item = {
      pid,
      sid,
      nodeId: saved.node.id,
      boardId: saved.board.id,
      color: saved.board.color,
    }
    readerStore.set({
      detail: { ...cur, excerpts: [...cur.excerpts, item] },
    })
  }
  void reloadBoard()
  flashTab(VIEW_MODE.BOARD)
}
