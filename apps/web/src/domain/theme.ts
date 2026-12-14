import { THEME_MODE } from '@easy-rss/shared'
import type { ThemeMode } from '@easy-rss/shared'

export const THEME_KEY = Object.freeze({
  PAPER: 'paper',
  LIGHT: 'light',
  SEPIA: 'sepia',
  DARK: 'dark',
} as const)

export type ThemeKey = (typeof THEME_KEY)[keyof typeof THEME_KEY]

export const THEME_LIST: readonly ThemeMode[] = Object.freeze([
  THEME_MODE.AUTO,
  THEME_MODE.LIGHT,
  THEME_MODE.SEPIA,
  THEME_MODE.DARK,
])

export const THEME_LABEL: Readonly<Record<ThemeMode, string>> = Object.freeze({
  [THEME_MODE.AUTO]: 'Paper',
  [THEME_MODE.LIGHT]: 'Light',
  [THEME_MODE.SEPIA]: 'Sepia',
  [THEME_MODE.DARK]: 'Dark',
})

const BOARD_HUES: ReadonlySet<string> = new Set([
  'yellow',
  'green',
  'blue',
  'pink',
  'purple',
  'orange',
])
const BOARD_FALLBACK = 'yellow'

// 默认纸墨主题随系统夜间自动转为暖墨深色，其余主题为手动保留态
export function resolveTheme(mode: ThemeMode, sysDark: boolean): ThemeKey {
  if (mode === THEME_MODE.AUTO) {
    return sysDark ? THEME_KEY.DARK : THEME_KEY.PAPER
  }
  return mode
}

// 画板色名转成当前主题下的荧光淡底变量
export function boardWash(color: string): string {
  return `var(--hl-${_hue(color)})`
}

export function boardInk(color: string): string {
  return `var(--hl-ink-${_hue(color)})`
}

function _hue(color: string): string {
  return BOARD_HUES.has(color) ? color : BOARD_FALLBACK
}
