import { z } from 'zod'
import {
  CONFIG_FROM,
  PARA_KIND,
  READ_SCOPE,
  RSS_MODE,
  WORD_STATE,
} from './domain/enums'

const ID_MAX = 160
const URL_MAX = 512
const USER_MAX = 128
const PASS_MAX = 256
const QUERY_MAX = 200
const LIMIT_DIGITS = 4
const DIGITS_RE = /^\d+$/

export const anchorSchema = z.strictObject({
  articleId: z.string().trim().min(1).max(ID_MAX),
  pid: z.string().trim().min(1).max(ID_MAX),
  sid: z.string().trim().min(1).max(ID_MAX).optional(),
  range: z.tuple([z.string().max(ID_MAX), z.string().max(ID_MAX)]).optional(),
})

export type Anchor = z.infer<typeof anchorSchema>

export const sentenceSchema = z.object({
  sid: z.string(),
  text: z.string(),
})

export type Sentence = z.infer<typeof sentenceSchema>

export const paraSchema = z.object({
  pid: z.string(),
  kind: z.nativeEnum(PARA_KIND),
  text: z.string(),
  sents: z.array(sentenceSchema),
  src: z.string().optional(),
})

export type Para = z.infer<typeof paraSchema>

export const feedSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  siteUrl: z.string(),
  iconUrl: z.string(),
  category: z.string(),
  unread: z.number().int().nonnegative(),
  color: z.string(),
})

export type Feed = z.infer<typeof feedSchema>

export const feedListSchema = z.object({
  feeds: z.array(feedSchema),
  unread: z.number().int().nonnegative(),
  starred: z.number().int().nonnegative(),
  lastSync: z.number().int().nullable(),
})

export type FeedList = z.infer<typeof feedListSchema>

export const articleSchema = z.object({
  id: z.string(),
  feedId: z.string(),
  feedTitle: z.string(),
  title: z.string(),
  url: z.string(),
  author: z.string(),
  summary: z.string(),
  pubAt: z.number().int(),
  read: z.boolean(),
  starred: z.boolean(),
  readMins: z.number().int().nonnegative(),
  color: z.string(),
})

export type Article = z.infer<typeof articleSchema>

export const artListSchema = z.object({
  articles: z.array(articleSchema),
  total: z.number().int().nonnegative(),
})

export type ArtList = z.infer<typeof artListSchema>

export const artQuerySchema = z.strictObject({
  feedId: z.string().trim().min(1).max(ID_MAX).optional(),
  scope: z.nativeEnum(READ_SCOPE).optional(),
  q: z.string().trim().max(QUERY_MAX).optional(),
  limit: z.string().trim().max(LIMIT_DIGITS).regex(DIGITS_RE).optional(),
})

export type ArtQuery = z.infer<typeof artQuerySchema>

export const readPosSchema = z.object({
  pid: z.string(),
  ratio: z.number().min(0).max(1),
  at: z.number().int(),
})

export type ReadPos = z.infer<typeof readPosSchema>

export const wordMarkSchema = z.object({
  word: z.string(),
  lemma: z.string(),
  state: z.nativeEnum(WORD_STATE),
  cardId: z.string().nullable(),
  stability: z.number().nonnegative(),
})

export type WordMark = z.infer<typeof wordMarkSchema>

export const excerptSchema = z.object({
  pid: z.string(),
  sid: z.string().nullable(),
  nodeId: z.string(),
  boardId: z.string(),
  color: z.string(),
})

export type ExcerptMark = z.infer<typeof excerptSchema>

export const cardMarkSchema = z.object({
  sid: z.string(),
  cardId: z.string(),
  lemmas: z.array(z.string()),
})

export type CardMark = z.infer<typeof cardMarkSchema>

export const artDetailSchema = articleSchema.extend({
  raw: z.array(paraSchema),
  paras: z.array(paraSchema),
  cleanOn: z.boolean(),
  readPos: readPosSchema.nullable(),
  words: z.array(wordMarkSchema),
  excerpts: z.array(excerptSchema),
  cards: z.array(cardMarkSchema),
})

export type ArtDetail = z.infer<typeof artDetailSchema>

export const artPatchSchema = z.strictObject({
  read: z.boolean().optional(),
  starred: z.boolean().optional(),
  cleanOn: z.boolean().optional(),
  readPos: z.strictObject({
    pid: z.string().trim().min(1).max(ID_MAX),
    ratio: z.number().min(0).max(1),
  }).optional(),
})

export type ArtPatch = z.infer<typeof artPatchSchema>

export const rssConfigSchema = z.object({
  url: z.string(),
  user: z.string(),
  mode: z.nativeEnum(RSS_MODE),
  hasPass: z.boolean(),
  hasApiPass: z.boolean(),
  from: z.nativeEnum(CONFIG_FROM),
  lastSync: z.number().int().nullable(),
  lastError: z.string(),
})

export type RssConfig = z.infer<typeof rssConfigSchema>

export const rssInputSchema = z.strictObject({
  url: z.string().trim().url().max(URL_MAX),
  user: z.string().trim().max(USER_MAX),
  pass: z.string().max(PASS_MAX).optional(),
  apiPass: z.string().max(PASS_MAX).optional(),
})

export type RssInput = z.infer<typeof rssInputSchema>

export const syncResSchema = z.object({
  ok: z.boolean(),
  mode: z.nativeEnum(RSS_MODE),
  feeds: z.number().int().nonnegative(),
  added: z.number().int().nonnegative(),
  at: z.number().int(),
  error: z.string(),
})

export type SyncRes = z.infer<typeof syncResSchema>
