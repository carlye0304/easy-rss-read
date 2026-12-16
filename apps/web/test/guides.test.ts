import { describe, expect, it } from 'vitest'
import { GUIDE_AXIS, GUIDE_KIND, RESIZE_DIR, snapCorner, snapMove, snapResize } from '@/domain/tree/guides'

describe('draw.io smart alignment guides', () => {
  it('snaps center-to-center across multiple blocks and merges co-linear span', () => {
    const others = [
      { x: 100, y: 40, w: 120, h: 60 },   // centerX = 160
      { x: 110, y: 260, w: 100, h: 60 },  // centerX = 160 (co-linear!)
      { x: 400, y: 150, w: 120, h: 60 },  // centerY = 180
    ]
    const moving = { x: 103, y: 147, w: 120, h: 60 } // centerX = 163 (3px off 160), centerY = 177 (3px off 180)
    const out = snapMove(moving, others, 1)
    expect(out.box.x).toBe(100)
    expect(out.box.y).toBe(150)
    const gx = out.guides.find((g) => g.axis === GUIDE_AXIS.X)
    const gy = out.guides.find((g) => g.axis === GUIDE_AXIS.Y)
    expect(gx?.kind).toBe(GUIDE_KIND.CENTER)
    expect(gx?.pos).toBe(160)
    // Spans both co-linear blocks (y=40..320) plus padding
    expect(gx?.from).toBeLessThanOrEqual(40)
    expect(gx?.to).toBeGreaterThanOrEqual(320)
    expect(gy?.kind).toBe(GUIDE_KIND.CENTER)
    expect(gy?.pos).toBe(180)
  })

  it('bypasses snapping when Alt is held and snaps resized right edge to peer', () => {
    const others = [{ x: 100, y: 40, w: 200, h: 80 }] // right edge = 300
    const bypassed = snapMove({ x: 103, y: 160, w: 200, h: 80 }, others, 1, true)
    expect(bypassed.box.x).toBe(103)
    expect(bypassed.guides).toHaveLength(0)

    const resized = snapResize({ x: 100, y: 180, w: 197, h: 70 }, RESIZE_DIR.SE, others, 1)
    expect(resized.box.w).toBe(200)
    expect(resized.guides.some((g) => g.axis === GUIDE_AXIS.X && g.pos === 300)).toBe(true)
  })

  it('keeps mouse-down start corner completely fixed across all 4 drag quadrants', () => {
    const start = { x: 300, y: 300 }
    const others = [{ x: 100, y: 100, w: 120, h: 80 }]
    // Drag NW only 20px left and 15px up -> right/bottom MUST remain pinned at (300, 300)
    const nw = snapCorner(start, { x: 280, y: 285 }, others, 1)
    expect(nw.box).toEqual({ x: 280, y: 285, w: 20, h: 15 })
    expect(nw.box.x + nw.box.w).toBe(300)
    expect(nw.box.y + nw.box.h).toBe(300)
    // Drag SE 18px right and 12px down -> top-left MUST remain pinned at (300, 300)
    const se = snapCorner(start, { x: 318, y: 312 }, others, 1)
    expect(se.box).toEqual({ x: 300, y: 300, w: 18, h: 12 })
  })
})
