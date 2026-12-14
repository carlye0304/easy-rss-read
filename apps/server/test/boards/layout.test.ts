import { describe, expect, it } from 'vitest'
import { childSpot, inboxSpot, layoutTree } from '@/domains/boards/domain/layout'
import { autoName, pickColor } from '@/domains/boards/domain/palette'

describe('board layout and naming', () => {
  it('stacks inbox spots with 24px offsets and wraps the pile', () => {
    const spots = [0, 1, 2, 6].map(inboxSpot)
    expect(spots[1]).toEqual({ x: (spots[0]?.x ?? 0) + 24, y: (spots[0]?.y ?? 0) + 24 })
    expect(spots[2]?.x).toBe(spots[0]?.x)
    expect(spots[3]?.y).toBe(spots[0]?.y)
  })

  it('places a new child right of the parent and below the last sibling', () => {
    const first = childSpot({ x: 100, y: 50 }, null)
    expect(first.x).toBeGreaterThan(100)
    expect(first.y).toBe(50)
    expect(childSpot({ x: 100, y: 50 }, first).y).toBeGreaterThan(first.y)
  })

  it('builds a tidy tree: parent left of children, siblings never overlap', () => {
    const ids = ['r', 'a', 'b', 'a1', 'a2', 'b1', 'solo']
    const links = [
      { from: 'r', to: 'a' },
      { from: 'r', to: 'b' },
      { from: 'a', to: 'a1' },
      { from: 'a', to: 'a2' },
      { from: 'b', to: 'b1' },
      { from: 'b1', to: 'r' },
      { from: 'x', to: 'r' },
    ]
    const spots = layoutTree(ids, links)
    expect(spots.size).toBe(ids.length)
    const at = (id: string) => spots.get(id) ?? { x: Number.NaN, y: Number.NaN }
    expect(at('r').x).toBeLessThan(at('a').x)
    expect(at('a').x).toBeLessThan(at('a1').x)
    expect(at('a1').y).toBeLessThan(at('a2').y)
    expect(at('a2').y).toBeLessThan(at('b1').y)
    expect(at('a').y).toBe((at('a1').y + at('a2').y) / 2)
    const ys = ['a1', 'a2', 'b1', 'solo'].map((id) => at(id).y)
    expect(new Set(ys).size).toBe(ys.length)
  })

  it('rotates board colors and names boards from title or first words', () => {
    expect(pickColor(0)).toBe('yellow')
    expect(pickColor(6)).toBe('yellow')
    expect(autoName('  The Title  ', 'ignored')).toBe('The Title')
    expect(autoName('', 'one two three four five six seven eight')).toBe('one two three four five six')
  })
})
