const SPLIT_KEY = 'atelier.split'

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
