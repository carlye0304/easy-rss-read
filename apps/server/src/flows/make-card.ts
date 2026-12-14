import type { Card, CardDrop, CardIn, CardSaved, CardTarget, MapNode, NodeCard } from '@easy-rss/shared'
import { lookupWord } from '@/domains/ai/application/lookup'
import { rawParas, readClean, readLooks, wordForms } from '@/domains/ai/application/text'
import { translateText } from '@/domains/ai/application/translate'
import { getNode, linkCard, unlinkCard } from '@/domains/boards/application/nodes'
import { getCard } from '@/domains/cards/application/cards'
import { dropCard, dropTarget, saveCard } from '@/domains/cards/application/save'
import { getArticle } from '@/domains/feeds/application/articles'
import { ERR_CODE, HTTP_STATUS, fail, isAppError } from '@/infra/errors'
import { findSentence, pickHardWord } from '@/flows/text'
import type { SentHit } from '@/flows/text'

export async function makeCard(input: CardIn, now: number): Promise<CardSaved> {
  const full = getArticle(input.articleId)
  const lists = [readClean(input.articleId, full.html).paras, rawParas(full.html)]
  const hit = findSentence(lists, input.sid)
    ?? fail(ERR_CODE.NOT_FOUND, 'Sentence not found', HTTP_STATUS.NOT_FOUND)
  const word = input.word ?? _autoWord(hit)
  const resolved = await _resolveCard(word, hit.sent.text)
  return saveCard({
    articleId: input.articleId,
    pid: hit.para.pid,
    sid: input.sid,
    text: hit.sent.text,
    trans: resolved.trans,
    target: resolved.target,
    title: full.article.title,
    feedTitle: full.article.feedTitle,
    color: full.article.color,
  }, now)
}

export async function nodeToCard(boardId: string, nodeId: string, now: number): Promise<NodeCard> {
  const node = getNode(boardId, nodeId)
  const existing = _existingCard(node, now)
  if (existing) {
    return { node, card: existing, merged: true }
  }
  const saved = await _cardFromNode(node, now)
  const linked = linkCard(boardId, nodeId, saved.card.id, now)
  return { node: linked, card: saved.card, merged: saved.merged }
}

export function removeCard(id: string, now: number): CardDrop {
  const out = dropCard(id, now)
  unlinkCard(id, now)
  return out
}

export function removeTarget(id: string, lemma: string, now: number): CardDrop {
  const out = dropTarget(id, lemma, now)
  if (!out.card) {
    unlinkCard(id, now)
  }
  return out
}

async function _cardFromNode(node: MapNode, now: number): Promise<CardSaved> {
  const anchor = node.anchor
  if (anchor?.sid) {
    try {
      return await makeCard({ articleId: anchor.articleId, sid: anchor.sid }, now)
    } catch (cause) {
      if (!isAppError(cause)) {
        throw cause
      }
    }
  }
  const trans = await translateText(node.text)
  return saveCard({
    articleId: anchor?.articleId ?? null,
    pid: anchor?.pid ?? null,
    sid: null,
    text: node.text,
    trans: trans.text,
    target: null,
    title: node.title,
    feedTitle: '',
    color: node.color,
  }, now)
}

function _existingCard(node: MapNode, now: number): Card | null {
  if (!node.cardId) {
    return null
  }
  try {
    return getCard(node.cardId, now)
  } catch {
    return null
  }
}

interface CardText {
  readonly trans: string
  readonly target: CardTarget | null
}

async function _resolveCard(word: string | null, sentence: string): Promise<CardText> {
  if (!word) {
    const trans = await translateText(sentence)
    return { trans: trans.text, target: null }
  }
  const info = await lookupWord({ word, sentence, countLook: false })
  return {
    trans: info.sentTrans,
    target: {
      word: info.word,
      lemma: info.lemma,
      ipa: info.ipa,
      pos: info.pos,
      meaning: info.meaning,
    },
  }
}

function _autoWord(hit: SentHit): string | null {
  const forms = wordForms([{ ...hit.para, sents: [hit.sent] }])
  const looks = readLooks([...new Set(forms.map((form) => form.lemma))])
  return pickHardWord(forms, looks)
}
