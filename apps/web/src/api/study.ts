import {
  cardDropSchema,
  cardListSchema,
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

export async function fetchCards(due: boolean): Promise<CardList> {
  return request(withQuery(CARDS_URL, { due: due ? DUE_FLAG : undefined }), cardListSchema)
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
