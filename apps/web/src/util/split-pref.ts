const SPLIT_KEY = 'atelier.split'
const SIDE_KEY = 'atelier.mapSide'

export const MAP_SIDE = Object.freeze({
  LEFT: 'left',
  RIGHT: 'right',
} as const)

export type MapSide = (typeof MAP_SIDE)[keyof typeof MAP_SIDE]

export function readSplit(): number | null {
  if (typeof window === 'undefined') {
    return null
  }
  try {
    const raw = window.localStorage.getItem(SPLIT_KEY)
    if (!raw) {
      return null
    }
    const num = Number(raw)
    return Number.isFinite(num) ? num : null
  } catch {
    return null
  }
}

export function writeSplit(pct: number): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(SPLIT_KEY, String(pct))
  } catch {
    // 隐私模式禁止存储时静默保留会话内比例
  }
}

export function readMapSide(): MapSide {
  if (typeof window === 'undefined') {
    return MAP_SIDE.RIGHT
  }
  try {
    return window.localStorage.getItem(SIDE_KEY) === MAP_SIDE.LEFT ? MAP_SIDE.LEFT : MAP_SIDE.RIGHT
  } catch {
    return MAP_SIDE.RIGHT
  }
}

export function writeMapSide(side: MapSide): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(SIDE_KEY, side)
  } catch {
    // 隐私模式禁止存储时静默保留会话内方向
  }
}
