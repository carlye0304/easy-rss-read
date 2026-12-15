import { z } from 'zod'
import { CANVAS_STYLE, THEME_MODE } from './domain/anchor'
import { FONT_FACE, READ_SCOPE } from './domain/enums'

const ID_MAX = 160
const HINT_MAX = 40
const HINTS_MAX = 50
const FONT_MIN = 14
const FONT_MAX = 32
const WIDTH_MIN = 560
const WIDTH_MAX = 1040
const CODE_MAX = 64
const MSG_MAX = 500

export const PREFS_BASE = Object.freeze({
  FONT_SIZE: 20,
  FONT_MIN,
  FONT_MAX,
  WIDTH_DEF: 680,
  WIDTH_MIN,
  WIDTH_MAX,
})

export const prefsSchema = z.object({
  theme: z.nativeEnum(THEME_MODE),
  canvasStyle: z.nativeEnum(CANVAS_STYLE),
  fontSize: z.number().int().min(FONT_MIN).max(FONT_MAX),
  readerWidth: z.number().int().min(WIDTH_MIN).max(WIDTH_MAX),
  phraseChunk: z.boolean(),
  font: z.nativeEnum(FONT_FACE),
  boardId: z.string().nullable(),
  hints: z.array(z.string()),
  autoClean: z.boolean(),
  autoSpeak: z.boolean(),
  bilingual: z.boolean(),
  scope: z.nativeEnum(READ_SCOPE),
  feedId: z.string().nullable(),
  articleId: z.string().nullable(),
  updatedAt: z.number().int(),
})

export type UserPrefs = z.infer<typeof prefsSchema>

export const prefsEditSchema = z.strictObject({
  theme: z.nativeEnum(THEME_MODE).optional(),
  canvasStyle: z.nativeEnum(CANVAS_STYLE).optional(),
  fontSize: z.number().int().min(FONT_MIN).max(FONT_MAX).optional(),
  readerWidth: z.number().int().min(WIDTH_MIN).max(WIDTH_MAX).optional(),
  phraseChunk: z.boolean().optional(),
  font: z.nativeEnum(FONT_FACE).optional(),
  boardId: z.string().trim().min(1).max(ID_MAX).nullable().optional(),
  hints: z.array(z.string().trim().min(1).max(HINT_MAX)).max(HINTS_MAX).optional(),
  autoClean: z.boolean().optional(),
  autoSpeak: z.boolean().optional(),
  bilingual: z.boolean().optional(),
  scope: z.nativeEnum(READ_SCOPE).optional(),
  feedId: z.string().trim().min(1).max(ID_MAX).nullable().optional(),
  articleId: z.string().trim().min(1).max(ID_MAX).nullable().optional(),
})

export type PrefsEdit = z.infer<typeof prefsEditSchema>

export const apiErrorSchema = z.object({
  code: z.string().max(CODE_MAX),
  message: z.string().max(MSG_MAX),
})

export type ApiError = z.infer<typeof apiErrorSchema>
