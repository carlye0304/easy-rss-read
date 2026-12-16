import { describe, expect, it } from 'vitest'
import { inboxSpot, layoutTree } from '@/domains/boards/domain/layout'
import type { TreeItem } from '@/domains/boards/domain/layout'
import { autoName, pickColor } from '@/domains/boards/domain/palette'

function item(id: string, parentId: string | null, order = 0, extra: Partial<TreeItem> = {}): TreeItem {
  return { id, parentId, order, collapsed: false, frame: false, ...extra }
}

describe('board layout and naming', () => {
  it('stacks inbox spots with 24px offsets and wraps the pile', () => {
    const spots = [0, 1, 2, 6].map(inboxSpot)
    expect(spots[1]).toEqual({ x: (spots[0]?.x ?? 0) + 24, y: (spots[0]?.y ?? 0) + 24 })
    expect(spots[2]?.x).toBe(spots[0]?.x)
    expect(spots[3]?.y).toBe(spots[0]?.y)
  })

  it('builds a tidy tree: parent left of children, siblings never overlap', () => {
    const ids = ['r', 'a', 'b', 'a1', 'a2', 'b1', 'solo']
    const items = [
      item('r', 'x'),
      item('a', 'r', 0),
      item('b', 'r', 1),
      item('a2', 'a', 1),
      item('a1', 'a', 0),
      item('b1', 'b'),
      item('solo', null, 1),
    ]
    const spots = layoutTree(items)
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

  it('keeps parent-child cycles finite by promoting the first cycle node to a root', () => {
    const spots = layoutTree([item('p', 'q'), item('q', 'p')])
    expect(spots.size).toBe(2)
    expect(spots.get('p')?.x).toBeLessThan(spots.get('q')?.x ?? 0)
  })

  it('skips the space of collapsed subtrees and pads frame groups', () => {
    const open = layoutTree([item('r', null), item('k1', 'r', 0), item('k2', 'r', 1), item('next', null, 1)])
    const shut = layoutTree([
      item('r', null, 0, { collapsed: true }),
      item('k1', 'r', 0),
      item('k2', 'r', 1),
      item('next', null, 1),
    ])
    expect(shut.has('k1')).toBe(false)
    expect(shut.get('next')?.y).toBeLessThan(open.get('next')?.y ?? 0)
    const framed = layoutTree([item('r', null, 0, { frame: true }), item('k1', 'r', 0), item('next', null, 1)])
    const plain = layoutTree([item('r', null), item('k1', 'r', 0), item('next', null, 1)])
    expect(framed.get('k1')?.x).toBeGreaterThan(plain.get('k1')?.x ?? 0)
    expect(framed.get('next')?.y).toBeGreaterThan(plain.get('next')?.y ?? 0)
  })

  it('rotates board colors and names boards from title or first words', () => {
    expect(pickColor(0)).toBe('yellow')
    expect(pickColor(6)).toBe('yellow')
    expect(autoName('  The Title  ', 'ignored')).toBe('The Title')
    expect(autoName('', 'one two three four five six seven eight')).toBe('one two three four five six')
  })
})
