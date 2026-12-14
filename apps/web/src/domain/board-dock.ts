import { NODE_KIND } from '@easy-rss/shared'
import type { MapNode } from '@easy-rss/shared'

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Size {
  readonly w: number
  readonly h: number
}

export interface NodeBox {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface DockEnds {
  readonly start: Point
  readonly end: Point
  readonly d: string
}

export interface DockSpotIn {
  readonly nodes: readonly MapNode[]
  readonly sizes: Readonly<Record<string, Size>>
  readonly moveId: string | null
  readonly moveAt: Point | null
}

const DOCK_X = 28
const TOP_PLAIN = 20
const TOP_INBOX = 52
const GAP_Y = 20
const BASE_NODE_H = 84
const BASE_TOPIC_H = 52
const HALF = 0.5
const MIN_SPAN_Y = 24
const ADJ_GAP_MAX = 48
const RAIL_INSET = 14

// 窄分屏脑图坞按单列纵向紧凑排布，保证所有节点完整显示零右缘裁切
export function dockSpots(input: DockSpotIn): ReadonlyMap<string, Point> {
  const hasInbox = input.nodes.some((node) => node.inbox)
  const ordered = [...input.nodes].sort(_dockOrder)
  const spots = new Map<string, Point>()
  let cursorY = hasInbox ? TOP_INBOX : TOP_PLAIN
  for (const node of ordered) {
    const height = _dockNodeH(node, input.sizes[node.id])
    const spot = node.id === input.moveId && input.moveAt
      ? input.moveAt
      : { x: DOCK_X, y: cursorY }
    spots.set(node.id, spot)
    cursorY += height + GAP_Y
  }
  return spots
}

export function dockEdgeEnds(fromBox: NodeBox, toBox: NodeBox): DockEnds {
  const down = toBox.y >= fromBox.y
  const upper = down ? fromBox : toBox
  const lower = down ? toBox : fromBox
  const gap = lower.y - (upper.y + upper.h)
  if (gap >= 0 && gap <= ADJ_GAP_MAX) {
    return _verticalEnds(fromBox, toBox, down)
  }
  const railX = Math.max(RAIL_INSET, fromBox.x - RAIL_INSET)
  const start = { x: fromBox.x, y: Math.round(fromBox.y + fromBox.h * HALF) }
  const end = { x: toBox.x, y: Math.round(toBox.y + toBox.h * HALF) }
  return {
    start,
    end,
    d: _svgCubic(start, { x: railX, y: start.y }, { x: railX, y: end.y }, end),
  }
}

function _verticalEnds(fromBox: NodeBox, toBox: NodeBox, down: boolean): DockEnds {
  const start = {
    x: Math.round(fromBox.x + fromBox.w * HALF),
    y: down ? fromBox.y + fromBox.h : fromBox.y,
  }
  const end = {
    x: Math.round(toBox.x + toBox.w * HALF),
    y: down ? toBox.y : toBox.y + toBox.h,
  }
  const span = Math.max(MIN_SPAN_Y, Math.round(Math.abs(end.y - start.y) * HALF))
  const sign = down ? 1 : -1
  const c1 = { x: start.x, y: start.y + sign * span }
  const c2 = { x: end.x, y: end.y - sign * span }
  return { start, end, d: _svgCubic(start, c1, c2, end) }
}

function _dockOrder(left: MapNode, right: MapNode): number {
  if (left.inbox !== right.inbox) {
    return left.inbox ? -1 : 1
  }
  if (left.y !== right.y) {
    return left.y - right.y
  }
  return left.x - right.x
}

function _dockNodeH(node: MapNode, measured: Size | undefined): number {
  if (measured && measured.h > 0) {
    return measured.h
  }
  return node.kind === NODE_KIND.TOPIC ? BASE_TOPIC_H : BASE_NODE_H
}

function _svgCubic(start: Point, c1: Point, c2: Point, end: Point): string {
  return `M ${String(start.x)} ${String(start.y)} C ${String(c1.x)} ${String(c1.y)}, ${String(c2.x)} ${String(c2.y)}, ${String(end.x)} ${String(end.y)}`
}
