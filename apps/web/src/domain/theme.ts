import { THEME_MODE } from '@easy-rss/shared'
import type { ThemeMode } from '@easy-rss/shared'

export const THEME_KEY = Object.freeze({
  PAPER: 'paper',
  LIGHT: 'light',
  SEPIA: 'sepia',
  DARK: 'dark',
  SLATE: 'slate',
  MIDNIGHT: 'midnight',
  OBSIDIAN: 'obsidian',
  FOREST: 'forest',
} as const)

export type ThemeKey = (typeof THEME_KEY)[keyof typeof THEME_KEY]

export const THEME_LIST: readonly ThemeMode[] = Object.freeze([
  THEME_MODE.AUTO,
  THEME_MODE.LIGHT,
  THEME_MODE.SEPIA,
  THEME_MODE.DARK,
  THEME_MODE.SLATE,
  THEME_MODE.MIDNIGHT,
  THEME_MODE.OBSIDIAN,
  THEME_MODE.FOREST,
])

export const THEME_LABEL: Readonly<Record<ThemeMode, string>> = Object.freeze({
  [THEME_MODE.AUTO]: 'Paper',
  [THEME_MODE.LIGHT]: 'Light',
  [THEME_MODE.SEPIA]: 'Sepia',
  [THEME_MODE.DARK]: 'Charcoal Dark',
  [THEME_MODE.SLATE]: 'Slate Dark',
  [THEME_MODE.MIDNIGHT]: 'Midnight Dark',
  [THEME_MODE.OBSIDIAN]: 'Obsidian OLED',
  [THEME_MODE.FOREST]: 'Forest Dark',
})

export const THEME_SHORT: Readonly<Record<ThemeMode, string>> = Object.freeze({
  [THEME_MODE.AUTO]: '暖纸',
  [THEME_MODE.LIGHT]: '纯白',
  [THEME_MODE.SEPIA]: '羊皮',
  [THEME_MODE.DARK]: '暖炭',
  [THEME_MODE.SLATE]: '石墨',
  [THEME_MODE.MIDNIGHT]: '午夜',
  [THEME_MODE.OBSIDIAN]: '曜石',
  [THEME_MODE.FOREST]: '苔原',
})

const DARK_KEYS: ReadonlySet<ThemeKey> = new Set([
  THEME_KEY.DARK,
  THEME_KEY.SLATE,
  THEME_KEY.MIDNIGHT,
  THEME_KEY.OBSIDIAN,
  THEME_KEY.FOREST,
])

export function isDarkTheme(key: ThemeKey): boolean {
  return DARK_KEYS.has(key)
}

export interface ClothTone {
  readonly cloth: string
  readonly silk: string
}

const BOARD_HUES: ReadonlySet<string> = new Set([
  'yellow',
  'green',
  'blue',
  'pink',
  'purple',
  'orange',
])
const TAG_SLOTS: ReadonlySet<string> = new Set(['0', '1', '2', '3', '4'])
const TAG_PREFIX = 'tag-'
const HEX_PREFIX = '#'
const VAR_PREFIX = 'var('
const BOARD_FALLBACK = 'yellow'
const CLOTH_ORDER: readonly string[] = Object.freeze(['green', 'orange', 'blue', 'yellow'])
const CLOTH_INDEX: ReadonlyMap<string, number> = new Map([
  ['green', 0],
  ['orange', 1],
  ['pink', 1],
  ['blue', 2],
  ['purple', 2],
  ['yellow', 3],
])

// 默认纸墨主题随系统夜间自动转为暖墨深色，其余主题为手动保留态
export function resolveTheme(mode: ThemeMode, sysDark: boolean): ThemeKey {
  if (mode === THEME_MODE.AUTO) {
    return sysDark ? THEME_KEY.DARK : THEME_KEY.PAPER
  }
  return mode
}

// 色签或画板色转成当前主题下的正文荧光淡底
export function boardWash(color: string): string {
  const raw = _rawTone(color)
  if (raw) {
    return `color-mix(in srgb, ${raw} var(--wash), transparent)`
  }
  return `var(--hl-${_hue(color)})`
}

export function boardInk(color: string): string {
  const raw = _rawTone(color)
  if (raw) {
    return raw
  }
  return `var(--hl-ink-${_hue(color)})`
}

// 学习集色名 → 书封布面与丝带（四种书脊色系：墨绿 / 陶土 / 藏青 / 赭石）
export function boardCloth(color: string): ClothTone {
  const index = CLOTH_INDEX.get(_hue(color)) ?? 0
  return { cloth: `var(--cloth-${String(index)})`, silk: `var(--silk-${String(index)})` }
}

// 新建学习集时按已有数量轮换四种书脊色
export function nextCloth(count: number): string {
  return CLOTH_ORDER[count % CLOTH_ORDER.length] ?? BOARD_FALLBACK
}

function _rawTone(color: string): string | null {
  const trimmed = color.trim()
  if (trimmed.startsWith(HEX_PREFIX) || trimmed.startsWith(VAR_PREFIX)) {
    return trimmed
  }
  if (TAG_SLOTS.has(trimmed)) {
    return `var(--tag-${trimmed})`
  }
  if (trimmed.startsWith(TAG_PREFIX) && TAG_SLOTS.has(trimmed.slice(TAG_PREFIX.length))) {
    return `var(--${trimmed})`
  }
  return null
}

function _hue(color: string): string {
  return BOARD_HUES.has(color) ? color : BOARD_FALLBACK
}
