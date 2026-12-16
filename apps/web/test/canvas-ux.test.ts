import { describe, expect, it } from 'vitest'
import { NODE_KIND, NODE_SHAPE } from '@easy-rss/shared'
import type { MapNode, StrokePt } from '@easy-rss/shared'
import { resolveRelPick } from '@/components/board/live/RelOverlay'
import { samplePressure, simplifyPts, strokeOutline } from '@/domain/ink'
import { layoutForest } from '@/domain/tree/layout'
import { buildRelWire, relEnds } from '@/domain/tree/viewport'

function mkFreeNode(id: string, x: number, y: number, w = 160, h = 64): MapNode {
  return {
    id,
    boardId: 'b-1',
    kind: NODE_KIND.TOPIC,
    text: '',
    summary: '',
    color: '#7AA2F7',
    anchor: null,
    sourceId: null,
    title: '',
    x,
    y,
    w,
    h,
    shape: NODE_SHAPE.CARD,
    free: true,
    cardId: null,
    inbox: false,
    parentId: null,
    sortOrder: 0,
    collapsed: false,
    cardTitle: id,
    note: '',
    tagColor: 'blue',
    isFrame: false,
    extras: [],
    createdAt: 1,
    updatedAt: 1,
  }
}

describe('4-way wire snapping and relation endpoint alignment', () => {
  it('routes wire preview across all 4 cardinal target directions matching relEnds', () => {
    const nodes: readonly MapNode[] = [
      mkFreeNode('src', 300, 300, 160, 60),
      mkFreeNode('right', 560, 300, 160, 60),
      mkFreeNode('left', 40, 300, 160, 60),
      mkFreeNode('below', 300, 460, 160, 60),
      mkFreeNode('above', 300, 120, 160, 60),
    ]
    const { spots } = layoutForest(nodes, null, {})
    const src = spots.get('src')!

    for (const dirId of ['right', 'left', 'below', 'above'] as const) {
      const target = spots.get(dirId)!
      const expected = relEnds(src, target, spots)
      const cursor = { x: target.x + target.w * 0.5, y: target.y + target.h * 0.5 }
      const wire = buildRelWire('src', cursor, spots)
      expect(wire).not.toBeNull()
      expect(wire?.toId).toBe(dirId)
      expect(wire?.d).toBe(expected.d)
      expect(wire?.start).toEqual(expected.start)
      expect(wire?.end).toEqual(expected.end)
      expect(wire?.endAng).toBe(expected.endAng)
      expect(wire?.snapBox).toEqual({ x: target.x, y: target.y, w: target.w, h: target.h })
    }

    // With 'right' occupying x=560, upward loop-back automatically bows around unblocked left side (x=300)
    const aboveEnds = relEnds(src, spots.get('above')!, spots)
    expect(aboveEnds.start).toEqual({ x: 300, y: 330 })
    expect(aboveEnds.endAng).toBe(0)
  })

  it('picks nearest cardinal source edge when dragging wire in open space', () => {
    const { spots } = layoutForest([mkFreeNode('src', 300, 300, 160, 60)], null, {})

    const toLeft = buildRelWire('src', { x: 180, y: 330 }, spots)!
    expect(toLeft.toId).toBeNull()
    expect(toLeft.snapBox).toBeNull()
    expect(toLeft.start).toEqual({ x: 300, y: 330 })
    expect(toLeft.endAng).toBe(Math.PI)

    const toBottom = buildRelWire('src', { x: 380, y: 470 }, spots)!
    expect(toBottom.start).toEqual({ x: 380, y: 360 })
    expect(toBottom.endAng).toBe(Math.PI * 0.5)

    const toTop = buildRelWire('src', { x: 380, y: 180 }, spots)!
    expect(toTop.start).toEqual({ x: 380, y: 300 })
    expect(toTop.endAng).toBe(-Math.PI * 0.5)
  })
})

describe('round-cap vector ink outline and smoothed pressure', () => {
  it('adds semicircular SVG arc endcaps to multi-point pen strokes and preserves 2-decimal pressure', () => {
    const pts: readonly StrokePt[] = [
      [100, 100, 0.55],
      [140, 100, 0.58],
      [180, 100, 0.52],
    ]
    const simplified = simplifyPts(pts, 1.6)
    expect(simplified[0]?.[2]).toBe(0.55)

    const path = strokeOutline(simplified, 4)
    expect(path.includes(' A ')).toBe(true)

    // Sudden 1ms mouse velocity spike should be smoothed instead of dropping straight to 0.2
    const p0 = samplePressure('mouse', 0, null, { x: 100, y: 100, t: 10 })
    const p1 = samplePressure('mouse', 0, { x: 100, y: 100, t: 10 }, { x: 160, y: 100, t: 11 }, p0)
    expect(p1).toBeGreaterThan(0.3)
  })

  it('keeps selected relation resolved when optimistic tmp-edge id swaps to saved id', () => {
    const saved = {
      id: 'edge-saved-1',
      fromId: 'n1',
      toId: 'n2',
      d: 'M 0 0 C 10 0, 20 0, 30 0',
      start: { x: 0, y: 0 },
      end: { x: 30, y: 0 },
      mid: { x: 15, y: 0 },
      endAng: 0,
      label: '',
    }
    const found = resolveRelPick([saved], { id: 'tmp-edge-1', fromId: 'n1', toId: 'n2', editing: true })
    expect(found?.id).toBe('edge-saved-1')
  })
})
