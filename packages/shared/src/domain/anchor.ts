export const VIEW_MODE = Object.freeze({
  READ: 'read',
  REVIEW: 'review',
  BOARD: 'board',
} as const)

export type ViewMode = (typeof VIEW_MODE)[keyof typeof VIEW_MODE]

export const THEME_MODE = Object.freeze({
  AUTO: 'auto',
  LIGHT: 'light',
  SEPIA: 'sepia',
  DARK: 'dark',
  SLATE: 'slate',
  MIDNIGHT: 'midnight',
  OBSIDIAN: 'obsidian',
  FOREST: 'forest',
} as const)

export type ThemeMode = (typeof THEME_MODE)[keyof typeof THEME_MODE]

export const NODE_KIND = Object.freeze({
  EXCERPT: 'excerpt',
  TOPIC: 'topic',
} as const)

export type NodeKind = (typeof NODE_KIND)[keyof typeof NODE_KIND]

export const EDGE_KIND = Object.freeze({
  CHILD: 'child',
  RELATION: 'relation',
} as const)

export type EdgeKind = (typeof EDGE_KIND)[keyof typeof EDGE_KIND]

export const GROUP_MODE = Object.freeze({
  ARTICLE: 'article',
} as const)

export type GroupMode = (typeof GROUP_MODE)[keyof typeof GROUP_MODE]

export const SRS_GRADE = Object.freeze({
  AGAIN: 'again',
  HARD: 'hard',
  GOOD: 'good',
  EASY: 'easy',
} as const)

export type SrsGrade = (typeof SRS_GRADE)[keyof typeof SRS_GRADE]

export const NODE_SHAPE = Object.freeze({
  CARD: 'card',
  RECT: 'rect',
  PILL: 'pill',
  DIAMOND: 'diamond',
  TEXT: 'text',
} as const)

export type NodeShape = (typeof NODE_SHAPE)[keyof typeof NODE_SHAPE]

export const CANVAS_STYLE = Object.freeze({
  PAPER: 'paper',
  BLUEPRINT: 'blueprint',
} as const)

export type CanvasStyle = (typeof CANVAS_STYLE)[keyof typeof CANVAS_STYLE]

export const INK_TOOL = Object.freeze({
  PEN: 'pen',
  MARKER: 'marker',
} as const)

export type InkTool = (typeof INK_TOOL)[keyof typeof INK_TOOL]

export const INK_SCOPE = Object.freeze({
  BOARD: 'board',
  ARTICLE: 'article',
} as const)

export type InkScope = (typeof INK_SCOPE)[keyof typeof INK_SCOPE]
