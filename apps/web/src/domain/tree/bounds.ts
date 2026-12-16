import type { NodeBox } from '@/domain/board'

export function calcBounds(items: readonly NodeBox[]): NodeBox {
  if (items.length === 0) {
    return { x: 0, y: 0, w: 1, h: 1 }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const spot of items) {
    minX = Math.min(minX, spot.x)
    minY = Math.min(minY, spot.y)
    maxX = Math.max(maxX, spot.x + spot.w)
    maxY = Math.max(maxY, spot.y + spot.h)
  }
  return {
    x: minX,
    y: minY,
    w: Math.max(maxX - minX, 1),
    h: Math.max(maxY - minY, 1),
  }
}
