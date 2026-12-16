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

export const TUTOR_ROLE = Object.freeze({
  USER: 'user',
  TUTOR: 'tutor',
} as const)

export type TutorRole = (typeof TUTOR_ROLE)[keyof typeof TUTOR_ROLE]

export const STEP_STAGE = Object.freeze({
  PREREQ: 'prereq',
  CORE: 'core',
  DEEP: 'deep',
} as const)

export type StepStage = (typeof STEP_STAGE)[keyof typeof STEP_STAGE]

export const STEP_SRC = Object.freeze({
  RSS: 'rss',
  WEB: 'web',
} as const)

export type StepSrc = (typeof STEP_SRC)[keyof typeof STEP_SRC]

export const TUTOR_PHASE = Object.freeze({
  CLARIFY: 'clarify',
  READY: 'ready',
  STUDY: 'study',
} as const)

export type TutorPhase = (typeof TUTOR_PHASE)[keyof typeof TUTOR_PHASE]

export const BRANCH_STATE = Object.freeze({
  ACTIVE: 'active',
  FOLDED: 'folded',
  PROMOTED: 'promoted',
} as const)

export type BranchState = (typeof BRANCH_STATE)[keyof typeof BRANCH_STATE]

export const TUTOR_ACT = Object.freeze({
  NONE: 'none',
  CANVAS: 'canvas',
  BRANCH: 'branch',
  GUIDE: 'guide',
} as const)

export type TutorActKind = (typeof TUTOR_ACT)[keyof typeof TUTOR_ACT]
