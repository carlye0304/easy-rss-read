import { ROOM, ROOM_LIST } from '@/domain/route'
import type { Room } from '@/domain/route'

const MAX_BADGE = 99
const BADGE_CAP = '99+'

export { ROOM_LIST }

export const ROOM_LABEL: Readonly<Record<Room, string>> = Object.freeze({
  [ROOM.SHELF]: 'Library',
  [ROOM.STUDIO]: 'Studio',
  [ROOM.REVIEW]: 'Review',
  [ROOM.SETTINGS]: 'Settings',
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
