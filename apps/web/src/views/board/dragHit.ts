import type { MapNode } from '@easy-rss/shared'
import type { GhostView, InsertBar } from '@/components/board/DragOverlay'
import type { NodeBox, Point } from '@/domain/board'
import { hasCycle } from '@/domain/tree/forest'
import { DROP_ZONE, dropMove, hitDropZone, siblingShift } from '@/domain/tree/moves'
import type { DropZone, MoveSlot } from '@/domain/tree/moves'
import { boxIntersects } from '@/domain/tree/viewport'

export interface DropHit {
  readonly targetId: string
  readonly zone: DropZone
  readonly slot: MoveSlot
  readonly insertBar: InsertBar | null
  readonly shifts: ReadonlyMap<string, number>
}

export interface GhostAnchor {
  readonly width: number
  readonly ox: number
  readonly oy: number
}

const OUTLINE_MAX_W = 352
const OUTLINE_RATIO = 0.82
const OUTLINE_OX = 0.62
const OUTLINE_LIFT_Y = 22
const INSERT_INSET = 4
const INSERT_TRIM = 8

export function makeGhostAnchor(rect: DOMRect, client: Point, outline: boolean): GhostAnchor {
  if (!outline) {
    return {
      width: Math.round(rect.width),
      ox: client.x - rect.left,
      oy: client.y - rect.top,
    }
  }
  const width = Math.round(Math.min(OUTLINE_MAX_W, rect.width * OUTLINE_RATIO))
  return {
    width,
    ox: width * OUTLINE_OX,
    oy: rect.height + OUTLINE_LIFT_Y,
  }
}

export function placeGhost(
  node: MapNode,
  client: Point,
  anchor: GhostAnchor,
  outline: boolean,
): GhostView {
  return {
    node,
    x: Math.round(client.x - anchor.ox),
    y: Math.round(client.y - anchor.oy),
    w: anchor.width,
    outline,
  }
}

export function evalDropHit(
  nodes: readonly MapNode[],
  dragId: string,
  client: Point,
  canvasRect: DOMRect | null,
  targets: ReadonlyMap<string, DOMRect>,
): DropHit | null {
  if (canvasRect && !_insideRect(client, canvasRect)) {
    return null
  }
  const targetId = _findHitId(nodes, dragId, client, targets)
  const rect = targetId ? targets.get(targetId) : undefined
  if (!targetId || !rect) {
    return null
  }
  const zone = hitDropZone(client.y, { top: rect.top, height: rect.height })
  const slot = dropMove(nodes, dragId, targetId, zone)
  if (!slot) {
    return null
  }
  return {
    targetId,
    zone,
    slot,
    insertBar: _buildInsertBar(rect, zone),
    shifts: siblingShift(nodes, dragId, targetId, zone),
  }
}

export function makeMarquee(start: Point, cur: Point, canvasRect: DOMRect): NodeBox {
  const left = Math.min(start.x, cur.x)
  const top = Math.min(start.y, cur.y)
  return {
    x: Math.round(left - canvasRect.left),
    y: Math.round(top - canvasRect.top),
    w: Math.round(Math.abs(cur.x - start.x)),
    h: Math.round(Math.abs(cur.y - start.y)),
  }
}

export function hitMarqueeIds(
  start: Point,
  cur: Point,
  targets: ReadonlyMap<string, DOMRect>,
): string[] {
  const selBox: NodeBox = {
    x: Math.min(start.x, cur.x),
    y: Math.min(start.y, cur.y),
    w: Math.abs(cur.x - start.x),
    h: Math.abs(cur.y - start.y),
  }
  const ids: string[] = []
  for (const [id, rect] of targets) {
    const itemBox: NodeBox = { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
    if (boxIntersects(selBox, itemBox)) {
      ids.push(id)
    }
  }
  return ids
}

function _findHitId(
  nodes: readonly MapNode[],
  dragId: string,
  client: Point,
  targets: ReadonlyMap<string, DOMRect>,
): string | null {
  for (const [id, rect] of targets) {
    if (id !== dragId && _insideRect(client, rect) && !hasCycle(nodes, dragId, id)) {
      return id
    }
  }
  return null
}

function _insideRect(pt: Point, rect: DOMRect): boolean {
  return pt.x >= rect.left && pt.x <= rect.right && pt.y >= rect.top && pt.y <= rect.bottom
}

function _buildInsertBar(rect: DOMRect, zone: DropZone): InsertBar | null {
  if (zone === DROP_ZONE.INSIDE) {
    return null
  }
  const y = zone === DROP_ZONE.BEFORE ? rect.top - 1 : rect.bottom - 1
  return {
    x: Math.round(rect.left + INSERT_INSET),
    y: Math.round(y),
    w: Math.max(1, Math.round(rect.width - INSERT_TRIM)),
  }
}
