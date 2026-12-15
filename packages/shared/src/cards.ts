import { z } from 'zod'
import { SRS_GRADE } from './domain/anchor'

const ID_MAX = 160
const WORD_MAX = 64
const FLAG_MAX = 1
const LIMIT_DIGITS = 4
const DIGITS_RE = /^\d+$/

export const targetSchema = z.object({
  word: z.string(),
  lemma: z.string(),
  ipa: z.string(),
  pos: z.string(),
  meaning: z.string(),
})

export type CardTarget = z.infer<typeof targetSchema>

export const srsSchema = z.object({
  dueAt: z.number().int(),
  interval: z.number().nonnegative(),
  ease: z.number().positive(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  stability: z.number().nonnegative(),
  lastAt: z.number().int().nullable(),
})

export type SrsState = z.infer<typeof srsSchema>

export const gradeNextSchema = z.object({
  again: z.string(),
  hard: z.string(),
  good: z.string(),
  easy: z.string(),
})

export type GradeNext = z.infer<typeof gradeNextSchema>

export const cardSchema = z.object({
  id: z.string(),
  articleId: z.string().nullable(),
  pid: z.string().nullable(),
  sid: z.string().nullable(),
  text: z.string(),
  trans: z.string(),
  targets: z.array(targetSchema),
  title: z.string(),
  feedTitle: z.string(),
  color: z.string(),
  srs: srsSchema,
  next: gradeNextSchema,
  createdAt: z.number().int(),
})

export type Card = z.infer<typeof cardSchema>

export const cardStatsSchema = z.object({
  dueCount: z.number().int().nonnegative(),
  doneToday: z.number().int().nonnegative(),
  newToday: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  nextDueAt: z.number().int().nullable(),
})

export type CardStats = z.infer<typeof cardStatsSchema>

export const cardListSchema = cardStatsSchema.extend({
  cards: z.array(cardSchema),
})

export type CardList = z.infer<typeof cardListSchema>

// boardId（可写 current）= 只复习该学习集的卡；feedId = 只复习该订阅源文章的卡；两者都给时 boardId 优先
export const cardQuerySchema = z.strictObject({
  due: z.string().trim().max(FLAG_MAX).optional(),
  limit: z.string().trim().max(LIMIT_DIGITS).regex(DIGITS_RE).optional(),
  boardId: z.string().trim().min(1).max(ID_MAX).optional(),
  feedId: z.string().trim().min(1).max(ID_MAX).optional(),
})

export type CardQuery = z.infer<typeof cardQuerySchema>

export const cardInSchema = z.strictObject({
  articleId: z.string().trim().min(1).max(ID_MAX),
  sid: z.string().trim().min(1).max(ID_MAX),
  word: z.string().trim().min(1).max(WORD_MAX).optional(),
})

export type CardIn = z.infer<typeof cardInSchema>

export const cardSavedSchema = z.object({
  card: cardSchema,
  merged: z.boolean(),
  stats: cardStatsSchema,
})

export type CardSaved = z.infer<typeof cardSavedSchema>

export const reviewInSchema = z.strictObject({
  grade: z.nativeEnum(SRS_GRADE),
})

export type ReviewIn = z.infer<typeof reviewInSchema>

export const reviewOutSchema = z.object({
  card: cardSchema,
  stats: cardStatsSchema,
})

export type ReviewOut = z.infer<typeof reviewOutSchema>

// 复习时原地预览语境：原句前后各一段
export const cardPeekSchema = z.object({
  before: z.string(),
  sentence: z.string(),
  after: z.string(),
  title: z.string(),
  feedTitle: z.string(),
  color: z.string(),
})

export type CardPeek = z.infer<typeof cardPeekSchema>

export const cardDropSchema = z.object({
  id: z.string(),
  card: cardSchema.nullable(),
  stats: cardStatsSchema,
})

export type CardDrop = z.infer<typeof cardDropSchema>
