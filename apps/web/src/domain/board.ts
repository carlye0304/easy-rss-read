import { NODE_KIND } from '@easy-rss/shared'
import type { Board, MapEdge, MapNode } from '@easy-rss/shared'
import { dockEdgeEnds } from '@/domain/board-dock'
import type { NodeBox, Point, Size } from '@/domain/board-dock'

export type { NodeBox, Point, Size } from '@/domain/board-dock'

export interface EdgeLine {
  readonly id: string
  readonly d: string
  readonly stroke: string
  readonly gradId: string | null
  readonly fromInk: string
  readonly toInk: string
  readonly start: Point
  readonly end: Point
}

export interface WireLine {
  readonly fromId: string
  readonly toId: string | null
  readonly d: string
  readonly end: Point
}

interface Ends {
  readonly start: Point
  readonly end: Point
  readonly d: string
}

const HALF = 0.5
const INBOX_LEFT = 28
const INBOX_TOP = 54
const INBOX_JOG = 8
const INBOX_STAGGER = 2
const INBOX_STEP = 104
const NODE_W = 252
const NODE_W_DOCK = 212
const NODE_H = 78
const TOPIC_W = 204
const TOPIC_W_DOCK = 172
const TOPIC_H = 50
const MIN_CURVE = 54
const LOOP_BOW = 72
const HIT_PAD = 10
const TOOLS_GAP = 50
const TOOLS_BELOW = 8
const TOOLS_MIN_Y = 52
const FIT_PAD_X = 28
const FIT_PAD_Y = 36
const FIT_MAX_X = 96
const FIT_MAX_Y = 120
const DEFAULT_VIEW_W = 720
const DEFAULT_VIEW_H = 520
const DEFAULT_INK = 'var(--ink-3)'
const GRAD_PREFIX = 'edge-grad-'

export const ZERO_POINT: Point = Object.freeze({ x: 0, y: 0 })

// 画板未命名时回退为序号（纯数字数据，不生成说明文字）
export function boardLabel(board: Board, boards: readonly Board[]): string {
  const clean = board.name.trim()
  if (clean) {
    return clean
  }
  const index = boards.findIndex((item) => item.id === board.id)
  return String(index >= 0 ? index + 1 : 1)
}

export function countInbox(nodes: readonly MapNode[]): number {
  return nodes.filter((node) => node.inbox).length
}

// 计算每个节点的画布显示坐标：拖拽中跟随指针，收件区节点排在左上角序列
export function nodeSpots(nodes: readonly MapNode[], moveId: string | null, moveAt: Point | null): ReadonlyMap<string, Point> {
  const spots = new Map<string, Point>()
  let slot = 0
  for (const node of nodes) {
    spots.set(node.id, _spotOf(node, slot, moveId, moveAt))
    if (node.inbox) {
      slot += 1
    }
  }
  return spots
}

export function nodeBoxes(
  nodes: readonly MapNode[],
  spots: ReadonlyMap<string, Point>,
  sizes: Readonly<Record<string, Size>>,
  docked: boolean,
): ReadonlyMap<string, NodeBox> {
  const boxes = new Map<string, NodeBox>()
  for (const node of nodes) {
    const spot = spots.get(node.id) ?? { x: node.x, y: node.y }
    const size = _resolveSize(node, sizes[node.id], docked)
    boxes.set(node.id, { x: spot.x, y: spot.y, w: size.w, h: size.h })
  }
  return boxes
}

export function buildEdges(
  nodes: readonly MapNode[],
  edges: readonly MapEdge[],
  boxes: ReadonlyMap<string, NodeBox>,
  docked = false,
): EdgeLine[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  return edges.flatMap((edge) => {
    const line = _buildEdge(edge, byId, boxes, docked)
    return line ? [line] : []
  })
}

export function buildWire(
  fromId: string,
  cursor: Point,
  nodes: readonly MapNode[],
  boxes: ReadonlyMap<string, NodeBox>,
): WireLine | null {
  const fromBox = boxes.get(fromId)
  if (!fromBox) {
    return null
  }
  const start = { x: fromBox.x + fromBox.w, y: fromBox.y + fromBox.h * HALF }
  const toId = _hitNode(cursor, fromId, nodes, boxes)
  const target = toId ? boxes.get(toId) : undefined
  const end = target ? { x: target.x, y: target.y + target.h * HALF } : cursor
  return { fromId, toId, d: _curvePath(start, end), end }
}

export function toolsSpot(box: NodeBox): Point {
  const y = box.y >= TOOLS_MIN_Y ? box.y - TOOLS_GAP : box.y + box.h + TOOLS_BELOW
  return { x: box.x, y }
}

export function topicCenter(pan: Point, view: Size, docked: boolean): Point {
  const size = _safeView(view)
  const nodeW = docked ? TOPIC_W_DOCK : TOPIC_W
  return {
    x: Math.round((size.w - nodeW) * HALF - pan.x),
    y: Math.round((size.h - TOPIC_H) * HALF - pan.y),
  }
}

export function fitBoardPan(nodes: readonly MapNode[], spots: ReadonlyMap<string, Point>): Point {
  if (nodes.length === 0) {
    return ZERO_POINT
  }
  const bounds = _minSpot(nodes, spots)
  const x = bounds.x < 0 || bounds.x > FIT_MAX_X ? Math.round(FIT_PAD_X - bounds.x) : 0
  const y = bounds.y < 0 || bounds.y > FIT_MAX_Y ? Math.round(FIT_PAD_Y - bounds.y) : 0
  return { x, y }
}

export function panToBox(box: NodeBox, view: Size): Point {
  const size = _safeView(view)
  return {
    x: Math.round((size.w - box.w) * HALF - box.x),
    y: Math.round((size.h - box.h) * HALF - box.y),
  }
}

function _safeView(view: Size): Size {
  return {
    w: view.w > 0 ? view.w : DEFAULT_VIEW_W,
    h: view.h > 0 ? view.h : DEFAULT_VIEW_H,
  }
}

function _spotOf(node: MapNode, slot: number, moveId: string | null, moveAt: Point | null): Point {
  if (node.id === moveId && moveAt) {
    return moveAt
  }
  if (node.inbox) {
    return { x: INBOX_LEFT + (slot % INBOX_STAGGER) * INBOX_JOG, y: INBOX_TOP + slot * INBOX_STEP }
  }
  return { x: node.x, y: node.y }
}

function _resolveSize(node: MapNode, measured: Size | undefined, docked: boolean): Size {
  if (measured && measured.w > 0 && measured.h > 0) {
    return measured
  }
  if (node.kind === NODE_KIND.TOPIC) {
    return { w: docked ? TOPIC_W_DOCK : TOPIC_W, h: TOPIC_H }
  }
  return { w: docked ? NODE_W_DOCK : NODE_W, h: NODE_H }
}

function _buildEdge(
  edge: MapEdge,
  byId: ReadonlyMap<string, MapNode>,
  boxes: ReadonlyMap<string, NodeBox>,
  docked: boolean,
): EdgeLine | null {
  const fromNode = byId.get(edge.from)
  const toNode = byId.get(edge.to)
  const fromBox = boxes.get(edge.from)
  const toBox = boxes.get(edge.to)
  if (!fromNode || !toNode || !fromBox || !toBox) {
    return null
  }
  const ends = docked ? dockEdgeEnds(fromBox, toBox) : _edgeEnds(fromBox, toBox)
  return _formatEdge(edge.id, fromNode.color, toNode.color, ends)
}

function _formatEdge(id: string, colorA: string, colorB: string, ends: Ends): EdgeLine {
  const fromInk = colorA || DEFAULT_INK
  const toInk = colorB || DEFAULT_INK
  const gradId = fromInk === toInk ? null : `${GRAD_PREFIX}${id}`
  return {
    id,
    d: ends.d,
    stroke: gradId ? `url(#${gradId})` : fromInk,
    gradId,
    fromInk,
    toInk,
    start: ends.start,
    end: ends.end,
  }
}

function _edgeEnds(fromBox: NodeBox, toBox: NodeBox): Ends {
  const y1 = fromBox.y + fromBox.h * HALF
  const y2 = toBox.y + toBox.h * HALF
  if (toBox.x >= fromBox.x + fromBox.w * HALF) {
    const start = { x: fromBox.x + fromBox.w, y: y1 }
    const end = { x: toBox.x, y: y2 }
    return { start, end, d: _curvePath(start, end) }
  }
  if (fromBox.x >= toBox.x + toBox.w * HALF) {
    const start = { x: fromBox.x, y: y1 }
    const end = { x: toBox.x + toBox.w, y: y2 }
    return { start, end, d: _curvePath(start, end) }
  }
  const start = { x: fromBox.x + fromBox.w, y: y1 }
  const end = { x: toBox.x + toBox.w, y: y2 }
  const outer = Math.max(start.x, end.x) + LOOP_BOW
  const d = _cubicSvg(start, { x: outer, y: y1 }, { x: outer, y: y2 }, end)
  return { start, end, d }
}

function _curvePath(start: Point, end: Point): string {
  const span = Math.max(MIN_CURVE, Math.round(Math.abs(end.x - start.x) * HALF))
  const sign = end.x >= start.x ? 1 : -1
  const ctrl1 = { x: start.x + sign * span, y: start.y }
  const ctrl2 = { x: end.x - sign * span, y: end.y }
  return _cubicSvg(start, ctrl1, ctrl2, end)
}

function _cubicSvg(start: Point, ctrl1: Point, ctrl2: Point, end: Point): string {
  const head = `M ${String(start.x)} ${String(start.y)}`
  const curve = `C ${String(ctrl1.x)} ${String(ctrl1.y)}, ${String(ctrl2.x)} ${String(ctrl2.y)}, ${String(end.x)} ${String(end.y)}`
  return `${head} ${curve}`
}

function _hitNode(cursor: Point, skipId: string, nodes: readonly MapNode[], boxes: ReadonlyMap<string, NodeBox>): string | null {
  for (const node of nodes) {
    const box = node.id === skipId ? undefined : boxes.get(node.id)
    if (box && _insideBox(cursor, box)) {
      return node.id
    }
  }
  return null
}

function _insideBox(point: Point, box: NodeBox): boolean {
  const inX = point.x >= box.x - HIT_PAD && point.x <= box.x + box.w + HIT_PAD
  const inY = point.y >= box.y - HIT_PAD && point.y <= box.y + box.h + HIT_PAD
  return inX && inY
}

function _minSpot(nodes: readonly MapNode[], spots: ReadonlyMap<string, Point>): Point {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  for (const node of nodes) {
    const spot = spots.get(node.id) ?? { x: node.x, y: node.y }
    minX = Math.min(minX, spot.x)
    minY = Math.min(minY, spot.y)
  }
  return { x: minX, y: minY }
}
