import type { NodeBox } from '@/domain/board'
import { RESIZE_DIR } from '@/domain/tree/guides'
import type { ResizeDir } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'

const MIN_W = 44
const MIN_H = 44
const MAX_SZ = 2400

export function otherBoxes(spots: ReadonlyMap<string, NodeSpot>, moving: ReadonlySet<string>): NodeBox[] {
  const out: NodeBox[] = []
  for (const spot of spots.values()) {
    if (!moving.has(spot.id) && !spot.frameHead) {
      out.push({ x: spot.x, y: spot.y, w: spot.w, h: spot.h })
    }
  }
  return out
}

export function moveBox(origin: NodeBox, dx: number, dy: number): NodeBox {
  return { x: Math.round(origin.x + dx), y: Math.round(origin.y + dy), w: origin.w, h: origin.h }
}

export function resizeBox(origin: NodeBox, dir: ResizeDir, dx: number, dy: number): NodeBox {
  let { x, y, w, h } = origin
  if (dir === RESIZE_DIR.NW || dir === RESIZE_DIR.SW) {
    const nextW = _clamp(origin.w - dx, MIN_W, MAX_SZ)
    x = origin.x + (origin.w - nextW)
    w = nextW
  } else {
    w = _clamp(origin.w + dx, MIN_W, MAX_SZ)
  }
  if (dir === RESIZE_DIR.NW || dir === RESIZE_DIR.NE) {
    const nextH = _clamp(origin.h - dy, MIN_H, MAX_SZ)
    y = origin.y + (origin.h - nextH)
    h = nextH
  } else {
    h = _clamp(origin.h + dy, MIN_H, MAX_SZ)
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
}

function _clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}
