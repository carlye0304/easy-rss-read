export const READ_SCOPE = Object.freeze({
  UNREAD: 'unread',
  ALL: 'all',
  STARRED: 'starred',
} as const)

export type ReadScope = (typeof READ_SCOPE)[keyof typeof READ_SCOPE]

export const RSS_MODE = Object.freeze({
  BASIC: 'basic',
  GREADER: 'greader',
} as const)

export type RssMode = (typeof RSS_MODE)[keyof typeof RSS_MODE]

export const WORD_STATE = Object.freeze({
  LOOKED: 'looked',
  LEARNING: 'learning',
  DUE: 'due',
  MASTERED: 'mastered',
} as const)

export type WordState = (typeof WORD_STATE)[keyof typeof WORD_STATE]

export const PARA_KIND = Object.freeze({
  TITLE: 'title',
  SUBTITLE: 'subtitle',
  TEXT: 'text',
  QUOTE: 'quote',
  ITEM: 'item',
  CODE: 'code',
  IMAGE: 'image',
} as const)

export type ParaKind = (typeof PARA_KIND)[keyof typeof PARA_KIND]

export const AI_ENGINE = Object.freeze({
  LLM: 'llm',
  ONLINE: 'online',
  LOCAL: 'local',
} as const)

export type AiEngine = (typeof AI_ENGINE)[keyof typeof AI_ENGINE]

export const FONT_FACE = Object.freeze({
  SERIF: 'serif',
  SANS: 'sans',
} as const)

export type FontFace = (typeof FONT_FACE)[keyof typeof FONT_FACE]

export const CONFIG_FROM = Object.freeze({
  ENV: 'env',
  SAVED: 'saved',
  NONE: 'none',
} as const)

export type ConfigFrom = (typeof CONFIG_FROM)[keyof typeof CONFIG_FROM]
