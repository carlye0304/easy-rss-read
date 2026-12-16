import { WORD_STATE } from '@easy-rss/shared'
import type { CleanOut, LookupIn, LookupRes, TransIn, TransOut, WordState } from '@easy-rss/shared'
import { cleanArticle } from '@/domains/ai/application/clean'
import { lookupWord } from '@/domains/ai/application/lookup'
import { readClean, rawParas } from '@/domains/ai/application/text'
import { translateParas, translateText } from '@/domains/ai/application/translate'
import { findCard, wordCards } from '@/domains/cards/application/cards'
import { getArticle } from '@/domains/feeds/application/articles'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'
import { findSentence } from '@/flows/text'

export async function cleanFor(articleId: string, force: boolean): Promise<CleanOut> {
  const full = getArticle(articleId)
  return cleanArticle({ articleId, html: full.html, force })
}

export async function translateFor(input: TransIn): Promise<TransOut> {
  if (input.articleId) {
    const full = getArticle(input.articleId)
    const { paras } = readClean(input.articleId, full.html)
    const out = await translateParas({ paras, pids: input.pids })
    if (!input.text) {
      return out
    }
    return { ...out, text: (await translateText(input.text)).text }
  }
  if (!input.text) {
    fail(ERR_CODE.BAD_INPUT, 'articleId or text is required', HTTP_STATUS.BAD_INPUT)
  }
  const single = await translateText(input.text)
  return { items: [], text: single.text, engine: single.engine }
}

export async function lookupFor(input: LookupIn, now: number): Promise<LookupRes> {
  const sentence = input.sentence ?? _sentenceOf(input.articleId, input.sid)
  const info = await lookupWord({ word: input.word, sentence })
  const cardId = findCard({ lemma: info.lemma, articleId: input.articleId, sid: input.sid })
  return {
    ...info,
    cardId,
    state: _stateOf(info.lemma, now),
  }
}

function _sentenceOf(articleId: string | undefined, sid: string | undefined): string {
  if (!articleId || !sid) {
    return ''
  }
  const full = getArticle(articleId)
  const lists = [readClean(articleId, full.html).paras, rawParas(full.html)]
  return findSentence(lists, sid)?.sent.text ?? ''
}

function _stateOf(lemma: string, now: number): WordState {
  return wordCards(now).get(lemma)?.state ?? WORD_STATE.LOOKED
}
