import {
  cardDropSchema,
  cardListSchema,
  cardPeekSchema,
  cardSavedSchema,
  cleanOutSchema,
  lookupResSchema,
  reviewOutSchema,
  transOutSchema,
} from '@easy-rss/shared'
import type {
  CardDrop,
  CardIn,
  CardList,
  CardPeek,
  CardSaved,
  CleanOut,
  LookupIn,
  LookupRes,
  ReviewOut,
  SrsGrade,
  TransIn,
  TransOut,
} from '@easy-rss/shared'
import { HTTP, request, seg, withQuery } from '@/api/client'

const CLEAN_URL = '/api/ai/clean'
const TRANS_URL = '/api/ai/translate'
const LOOKUP_URL = '/api/ai/lookup'
const CARDS_URL = '/api/cards'
const DUE_FLAG = '1'
const AI_TIMEOUT_MS = 60_000

export async function cleanArticle(articleId: string): Promise<CleanOut> {
  return request(CLEAN_URL, cleanOutSchema, {
    method: HTTP.POST,
    body: { articleId },
    timeout: AI_TIMEOUT_MS,
  })
}

export async function translate(input: TransIn): Promise<TransOut> {
  return request(TRANS_URL, transOutSchema, {
    method: HTTP.POST,
    body: input,
    timeout: AI_TIMEOUT_MS,
  })
}

export async function lookupWord(input: LookupIn): Promise<LookupRes> {
  return request(LOOKUP_URL, lookupResSchema, {
    method: HTTP.POST,
    body: input,
    timeout: AI_TIMEOUT_MS,
  })
}

export interface CardFilter {
  readonly due: boolean
  readonly boardId?: string | null
}

// boardId 省略 = 全部卡组；给了则只取该学习集的卡
export async function fetchCards(filter: CardFilter): Promise<CardList> {
  const query = {
    due: filter.due ? DUE_FLAG : undefined,
    boardId: filter.boardId ?? undefined,
  }
  return request(withQuery(CARDS_URL, query), cardListSchema)
}

export async function undoGrade(id: string): Promise<ReviewOut> {
  return request(`${CARDS_URL}/${seg(id)}/undo`, reviewOutSchema, { method: HTTP.POST })
}

export async function fetchPeek(id: string): Promise<CardPeek> {
  return request(`${CARDS_URL}/${seg(id)}/context`, cardPeekSchema)
}

export async function saveCard(input: CardIn): Promise<CardSaved> {
  return request(CARDS_URL, cardSavedSchema, {
    method: HTTP.POST,
    body: input,
    timeout: AI_TIMEOUT_MS,
  })
}

export async function gradeCard(id: string, grade: SrsGrade): Promise<ReviewOut> {
  return request(`${CARDS_URL}/${seg(id)}/review`, reviewOutSchema, {
    method: HTTP.POST,
    body: { grade },
  })
}

export async function dropTarget(id: string, lemma: string): Promise<CardDrop> {
  return request(`${CARDS_URL}/${seg(id)}/targets/${seg(lemma)}`, cardDropSchema, {
    method: HTTP.DELETE,
  })
}
