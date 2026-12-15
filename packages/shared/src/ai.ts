import { z } from 'zod'
import { AI_ENGINE, WORD_STATE } from './domain/enums'
import { paraSchema } from './feeds'

const ID_MAX = 160
const WORD_MAX = 64
const SENT_MAX = 2000
const TEXT_MAX = 8000
const PIDS_MAX = 400
const URL_MAX = 512
const KEY_MAX = 256
const ERR_MAX = 400

export const AI_CHANNEL = Object.freeze({
  MAIN: 'main',
  TUTOR: 'tutor',
  SEARCH: 'search',
  WORKER: 'worker',
} as const)

export type AiChannel = (typeof AI_CHANNEL)[keyof typeof AI_CHANNEL]

export const cleanInSchema = z.strictObject({
  articleId: z.string().trim().min(1).max(ID_MAX),
  force: z.boolean().optional(),
})

export type CleanIn = z.infer<typeof cleanInSchema>

export const cleanOutSchema = z.object({
  articleId: z.string(),
  paras: z.array(paraSchema),
  engine: z.nativeEnum(AI_ENGINE),
})

export type CleanOut = z.infer<typeof cleanOutSchema>

export const transInSchema = z.strictObject({
  articleId: z.string().trim().min(1).max(ID_MAX).optional(),
  pids: z.array(z.string().trim().min(1).max(ID_MAX)).max(PIDS_MAX).optional(),
  text: z.string().trim().min(1).max(TEXT_MAX).optional(),
})

export type TransIn = z.infer<typeof transInSchema>

export const sentTransSchema = z.object({
  sid: z.string(),
  trans: z.string(),
})

export type SentTrans = z.infer<typeof sentTransSchema>

export const paraTransSchema = z.object({
  pid: z.string(),
  trans: z.string(),
  sents: z.array(sentTransSchema),
})

export type ParaTrans = z.infer<typeof paraTransSchema>

export const transOutSchema = z.object({
  items: z.array(paraTransSchema),
  text: z.string(),
  engine: z.nativeEnum(AI_ENGINE),
})

export type TransOut = z.infer<typeof transOutSchema>

export const lookupInSchema = z.strictObject({
  word: z.string().trim().min(1).max(WORD_MAX),
  sentence: z.string().trim().max(SENT_MAX).optional(),
  articleId: z.string().trim().min(1).max(ID_MAX).optional(),
  sid: z.string().trim().min(1).max(ID_MAX).optional(),
})

export type LookupIn = z.infer<typeof lookupInSchema>

export const lookupResSchema = z.object({
  word: z.string(),
  lemma: z.string(),
  ipa: z.string(),
  pos: z.string(),
  meaning: z.string(),
  sentTrans: z.string(),
  cardId: z.string().nullable(),
  state: z.nativeEnum(WORD_STATE),
  looks: z.number().int().nonnegative(),
  audio: z.string(),
  engine: z.nativeEnum(AI_ENGINE),
})

export type LookupRes = z.infer<typeof lookupResSchema>

export const aiSlotSchema = z.object({
  baseUrl: z.string(),
  model: z.string(),
  hasKey: z.boolean(),
  keyHint: z.string(),
})

export type AiSlot = z.infer<typeof aiSlotSchema>

export const aiConfigSchema = z.object({
  main: aiSlotSchema,
  tutor: aiSlotSchema,
  search: aiSlotSchema,
  worker: aiSlotSchema,
})

export type AiConfig = z.infer<typeof aiConfigSchema>

export const slotInSchema = z.strictObject({
  baseUrl: z.string().trim().max(URL_MAX).optional(),
  model: z.string().trim().max(KEY_MAX).optional(),
  apiKey: z.string().trim().max(KEY_MAX).optional(),
  clearKey: z.boolean().optional(),
})

export type AiSlotIn = z.infer<typeof slotInSchema>

export const aiPatchSchema = z.strictObject({
  main: slotInSchema.optional(),
  tutor: slotInSchema.optional(),
  search: slotInSchema.optional(),
  worker: slotInSchema.optional(),
})

export type AiConfigIn = z.infer<typeof aiPatchSchema>

export const probeInSchema = z.strictObject({
  channel: z.nativeEnum(AI_CHANNEL),
})

export type AiTestIn = z.infer<typeof probeInSchema>

export const probeOutSchema = z.object({
  ok: z.boolean(),
  channel: z.nativeEnum(AI_CHANNEL),
  status: z.number().int(),
  model: z.string(),
  ms: z.number().int().nonnegative(),
  error: z.string().max(ERR_MAX),
})

export type AiTestOut = z.infer<typeof probeOutSchema>
