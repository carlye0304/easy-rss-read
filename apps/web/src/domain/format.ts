const MIN_MS = 60_000
const HOUR_MS = 60 * MIN_MS
const DAY_MS = 24 * HOUR_MS
const WEEK_DAYS = 7
const PAD = 2
const ZERO = '0'

// 只输出数据（数字 + 单位字母），界面上不出现任何文案
export function relTime(at: number, now: number): string {
  const diff = Math.max(0, now - at)
  if (diff < HOUR_MS) {
    return `${String(Math.max(1, Math.round(diff / MIN_MS)))}m`
  }
  if (diff < DAY_MS) {
    return `${String(Math.round(diff / HOUR_MS))}h`
  }
  const days = Math.round(diff / DAY_MS)
  if (days < WEEK_DAYS) {
    return `${String(days)}d`
  }
  return `${String(Math.round(days / WEEK_DAYS))}w`
}

export function clockTime(at: number): string {
  const date = new Date(at)
  const hour = String(date.getHours()).padStart(PAD, ZERO)
  const min = String(date.getMinutes()).padStart(PAD, ZERO)
  return `${hour}:${min}`
}

// 跨天的下次到期显示为日期 + 时间
export function dueTime(at: number, now: number): string {
  if (at - now < DAY_MS) {
    return clockTime(at)
  }
  const date = new Date(at)
  return `${String(date.getMonth() + 1)}.${String(date.getDate())} ${clockTime(at)}`
}

export function readMins(mins: number): string {
  return `${String(Math.max(1, mins))}m`
}
