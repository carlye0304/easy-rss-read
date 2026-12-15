import { describe, expect, it } from 'vitest'
import { ROOM } from '@/domain/route'
import { ROOM_LABEL, ROOM_LIST, formatBadge } from '@/domain/nav'

describe('navigation domain', () => {
  it('exposes the three atelier rooms in order', () => {
    expect(ROOM_LIST).toEqual([ROOM.SHELF, ROOM.STUDIO, ROOM.REVIEW])
    expect(ROOM_LABEL[ROOM.SHELF]).toBe('Library')
    expect(ROOM_LABEL[ROOM.STUDIO]).toBe('Studio')
    expect(ROOM_LABEL[ROOM.REVIEW]).toBe('Review')
  })

  it('formats numeric badge without text noise', () => {
    expect(formatBadge(0)).toBe('')
    expect(formatBadge(12)).toBe('12')
    expect(formatBadge(150)).toBe('99+')
  })
})
