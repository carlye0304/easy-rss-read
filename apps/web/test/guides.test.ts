import { describe, expect, it } from 'vitest'
import { GUIDE_AXIS, GUIDE_KIND, RESIZE_DIR, snapMove, snapResize } from '@/domain/tree/guides'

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
})
