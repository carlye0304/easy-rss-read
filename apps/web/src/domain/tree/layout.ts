import type { MapNode } from '@easy-rss/shared'
import { cardView, nodeOrigins, tagVar } from '@/domain/board'
import type { NodeBox, Point, Size } from '@/domain/board'
import { bucketTree, countSubtree, visibleRoots } from '@/domain/tree/forest'
import { taperedInk } from '@/domain/tree/ink'

export { taperedInk } from '@/domain/tree/ink'

export interface NodeSpot {
  readonly id: string
  readonly node: MapNode
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly depth: number
  readonly frameHead: boolean
  readonly kids: number
  readonly hidden: number
}

export interface FrameRect {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly tag: string
}

export interface TreeEdge {
  readonly id: string
  readonly toId: string
  readonly d: string
  readonly ink: string
  readonly tint: string
  readonly maskBox: NodeBox
}

export interface MapBounds extends Size {
  readonly x: number
  readonly y: number
}

export interface MapLayout {
  readonly items: readonly NodeSpot[]
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly frames: readonly FrameRect[]
  readonly edges: readonly TreeEdge[]
  readonly bounds: MapBounds
}

interface MeasureBox {
  readonly node: MapNode
  readonly children: readonly MeasureBox[]
  readonly frame: boolean
  readonly width: number
  readonly height: number
  readonly subtreeH: number
  readonly depth: number
  readonly kids: number
  readonly hidden: number
}

interface MeasureCtx {
  readonly buckets: ReadonlyMap<string | null, readonly MapNode[]>
  readonly heights: Readonly<Record<string, number>>
  readonly seen: Set<string>
}

interface PlaceCtx {
  readonly items: NodeSpot[]
  readonly spots: Map<string, NodeSpot>
  readonly frames: FrameRect[]
  readonly edges: TreeEdge[]
}

const COL_WIDTHS: readonly number[] = Object.freeze([158, 186, 210])
const MAX_COL_IDX = 2
const DEFAULT_COL_W = 210
const FRAME_HEAD_W = 188
const FRAME_HEAD_H = 32
const COL_GAP = 60
const SIB_GAP = 26
const FRAME_GAP = 20
const ROOT_GAP = 34
const FRAME_PAD_X = 18
const FRAME_LABEL_X = 4
const FRAME_TOP_Y = 26
const FRAME_CHILD_Y = 44
const FRAME_SPAN_ADD = 64
const BASE_CARD_H = 52
const COPY_ADD_H = 42
const NOTE_ADD_H = 28
const ORIGIN_ADD_H = 28
const HALF = 0.5

export function colWidth(depth: number, frameHead: boolean): number {
  if (frameHead) {
    return FRAME_HEAD_W
  }
  const idx = Math.min(Math.max(depth, 0), MAX_COL_IDX)
  return COL_WIDTHS[idx] ?? DEFAULT_COL_W
}

export function layoutForest(
  nodes: readonly MapNode[],
  focusId: string | null,
  heights: Readonly<Record<string, number>> = {},
): MapLayout {
  const buckets = bucketTree(nodes)
  const roots = visibleRoots(nodes, buckets, focusId)
  const mCtx: MeasureCtx = { buckets, heights, seen: new Set() }
  const pCtx: PlaceCtx = { items: [], spots: new Map(), frames: [], edges: [] }
  let cursorY = 0
  for (const root of roots) {
    const measured = _measure(mCtx, root, 0)
    if (!measured) {
      continue
    }
    const at = root.free ? { x: root.x, y: root.y } : { x: 0, y: cursorY }
    _place(pCtx, measured, at, null)
    if (!root.free) {
      cursorY += measured.subtreeH + ROOT_GAP
    }
  }
  return {
    items: pCtx.items,
    spots: pCtx.spots,
    frames: pCtx.frames,
    edges: pCtx.edges,
    bounds: _calcBounds(pCtx.items),
  }
}

function _measure(ctx: MeasureCtx, node: MapNode, depth: number): MeasureBox | null {
  if (ctx.seen.has(node.id)) {
    return null
  }
  ctx.seen.add(node.id)
  const rawKids = ctx.buckets.get(node.id) ?? []
  const frame = _isOpenFrame(node, rawKids.length)
  const width = node.w ?? colWidth(depth, frame)
  const height = node.h ?? _nodeHeight(node, frame, ctx.heights[node.id])
  const children = _measureKids(ctx, rawKids, node.collapsed, depth + (frame ? 0 : 1))
  const subtreeH = _calcSubtreeH(children, frame, height)
  return {
    node,
    children,
    frame,
    width,
    height,
    subtreeH,
    depth,
    kids: rawKids.length,
    hidden: countSubtree(ctx.buckets, node.id),
  }
}

function _isOpenFrame(node: MapNode, kidCount: number): boolean {
  return node.isFrame && !node.collapsed && kidCount > 0
}

function _measureKids(
  ctx: MeasureCtx,
  rawKids: readonly MapNode[],
  collapsed: boolean,
  nextDepth: number,
): readonly MeasureBox[] {
  if (collapsed) {
    return []
  }
  return rawKids.flatMap((child) => {
    const box = _measure(ctx, child, nextDepth)
    return box ? [box] : []
  })
}

function _calcSubtreeH(children: readonly MeasureBox[], frame: boolean, height: number): number {
  const gap = frame ? FRAME_GAP : SIB_GAP
  const childSum = children.reduce((acc, item) => acc + item.subtreeH, 0)
  const span = childSum + Math.max(0, children.length - 1) * gap
  return frame ? span + FRAME_SPAN_ADD : Math.max(height, span)
}

function _place(
  ctx: PlaceCtx,
  box: MeasureBox,
  origin: Point,
  port: Point | null,
): number {
  const cy = origin.y + box.subtreeH * HALF
  const px = box.frame ? origin.x + FRAME_LABEL_X : origin.x
  const py = box.frame ? origin.y : cy - box.height * HALF
  const spot: NodeSpot = {
    id: box.node.id,
    node: box.node,
    x: Math.round(px),
    y: Math.round(py),
    w: box.width,
    h: box.height,
    depth: box.depth,
    frameHead: box.frame,
    kids: box.kids,
    hidden: box.hidden,
  }
  ctx.items.push(spot)
  ctx.spots.set(spot.id, spot)
  if (port) {
    ctx.edges.push(_makeTreeEdge(port, { x: origin.x, y: cy }, box.node))
  }
  const right = _placeChildren(ctx, box, origin, cy)
  if (!box.frame) {
    return right
  }
  const frameRight = right + FRAME_PAD_X
  ctx.frames.push({
    id: box.node.id,
    x: Math.round(origin.x),
    y: Math.round(origin.y + FRAME_TOP_Y),
    w: Math.round(frameRight - origin.x),
    h: Math.round(box.subtreeH - FRAME_TOP_Y),
    tag: tagVar(box.node.tagColor, box.node.color),
  })
  return frameRight
}

function _placeChildren(ctx: PlaceCtx, box: MeasureBox, origin: Point, cy: number): number {
  let maxRight = origin.x + box.width
  let childY = origin.y + (box.frame ? FRAME_CHILD_Y : 0)
  const childX = box.frame ? origin.x + FRAME_PAD_X : origin.x + box.width + COL_GAP
  const nextPort = box.frame ? null : { x: origin.x + box.width, y: cy }
  const stepGap = box.frame ? FRAME_GAP : SIB_GAP
  for (const child of box.children) {
    const endX = _place(ctx, child, { x: childX, y: childY }, nextPort)
    maxRight = Math.max(maxRight, endX)
    childY += child.subtreeH + stepGap
  }
  return maxRight
}

function _makeTreeEdge(start: Point, end: Point, target: MapNode): TreeEdge {
  const stroke = taperedInk(start, end)
  const tag = tagVar(target.tagColor, target.color)
  return {
    id: target.id,
    toId: target.id,
    d: stroke.d,
    ink: stroke.ink,
    tint: `color-mix(in srgb, ${tag} 60%, var(--ink-2))`,
    maskBox: stroke.maskBox,
  }
}

function _nodeHeight(node: MapNode, frameHead: boolean, measured: number | undefined): number {
  if (frameHead) {
    return FRAME_HEAD_H
  }
  if (measured && measured > 0) {
    return measured
  }
  const text = cardView(node)
  const origins = nodeOrigins(node)
  let est = BASE_CARD_H
  if (text.copy) {
    est += COPY_ADD_H
  }
  if (node.note.trim()) {
    est += NOTE_ADD_H
  }
  if (origins.length > 0) {
    est += ORIGIN_ADD_H
  }
  return est
}

function _calcBounds(items: readonly NodeSpot[]): MapBounds {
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
