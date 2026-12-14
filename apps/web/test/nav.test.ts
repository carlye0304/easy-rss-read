import { describe, expect, it } from 'vitest'
import { VIEW_MODE } from '@easy-rss/shared'
import { MODE_LIST, formatBadge } from '@/domain/nav'

describe('navigation domain', () => {
  it('exposes the three core modes', () => {
    expect(MODE_LIST).toEqual([
      VIEW_MODE.READ,
      VIEW_MODE.REVIEW,
      VIEW_MODE.BOARD,
    ])
  })

  it('formats numeric badge without text noise', () => {
    expect(formatBadge(0)).toBe('')
    expect(formatBadge(12)).toBe('12')
    expect(formatBadge(150)).toBe('99+')
  })
})
