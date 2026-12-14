import { VIEW_MODE } from '@easy-rss/shared'
import type { ViewMode } from '@easy-rss/shared'

const MAX_BADGE = 99
const BADGE_CAP = '99+'

export const MODE_LIST: readonly ViewMode[] = Object.freeze([
  VIEW_MODE.READ,
  VIEW_MODE.REVIEW,
  VIEW_MODE.BOARD,
])

export const MODE_LABEL: Readonly<Record<ViewMode, string>> = Object.freeze({
  [VIEW_MODE.READ]: 'Read',
  [VIEW_MODE.REVIEW]: 'Review',
  [VIEW_MODE.BOARD]: 'Board',
})

export function formatBadge(count: number): string {
  if (count <= 0) {
    return ''
  }
  if (count > MAX_BADGE) {
    return BADGE_CAP
  }
  return String(count)
}
