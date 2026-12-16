import type { InkStroke } from '@easy-rss/shared'
import { drawInkStrokes, hitRelEdge, pathFromD } from '@/components/board/live/boardStrokePaint'
import type { WorldRect } from '@/components/board/live/boardStrokePaint'
import type { NodeBox, Point } from '@/domain/board'
import type { NodeSpot, TreeEdge } from '@/domain/tree/layout'
import { relEnds } from '@/domain/tree/viewport'
import type { RelLine, Viewport } from '@/domain/tree/viewport'

export { hitRelEdge }

export interface StaticData {
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly treeEdges: readonly TreeEdge[]
  readonly relEdges: readonly RelLine[]
  readonly strokes: readonly InkStroke[]
}

export interface ThemeInk {
  readonly relStroke: string
  readonly treeStroke: string
  readonly accent: string
}

export interface BaseFrame {
  readonly vp: Viewport
  readonly pad: number
  readonly w: number
  readonly h: number
  readonly data: StaticData
  readonly skipIds: ReadonlySet<string>
  readonly hiddenInk: ReadonlySet<string>
  readonly colors: ThemeInk
}

export interface HotFrame {
  readonly vp: Viewport
  readonly data: StaticData
  readonly liveMap: ReadonlyMap<string, NodeBox>
  readonly colors: ThemeInk
}

const HALF = 0.5
const REL_W = 1.4
const TREE_W = 2
const ARROW_LEN = 7
const ARROW_ANG = 0.44
const DASH_A = 4.5
const DASH_B = 3.5
const CULL_PAD = 40
const CAP_ROUND = 'round'
const JOIN_ROUND = 'round'

// 静态底图：仅绘制未参与拖拽的树边/关联边 + 视口裁切的历史笔迹（分批次减少状态切换）
export function paintBase(ctx: CanvasRenderingContext2D, frame: BaseFrame): void {
  const { vp, pad, data, skipIds, hiddenInk, colors } = frame
  const view = _viewRect(vp, pad, frame.w, frame.h)
  ctx.save()
  ctx.translate(vp.x + pad, vp.y + pad)
  ctx.scale(vp.scale, vp.scale)
  _drawTrees(ctx, data.treeEdges, skipIds, view, colors.treeStroke)
  _drawRels(ctx, data.relEdges, skipIds, view, colors.relStroke)
  drawInkStrokes(ctx, data.strokes, hiddenInk, view)
  ctx.restore()
}

// 动态热边：单/多节点拖拽缩放期间仅重绘连接活动节点的边，零底图重绘
export function paintHot(
  ctx: CanvasRenderingContext2D,
  frame: HotFrame,
): ReadonlyMap<string, Point> {
  const { vp, data, liveMap, colors } = frame
  const mids = new Map<string, Point>()
  ctx.save()
  ctx.translate(vp.x, vp.y)
  ctx.scale(vp.scale, vp.scale)
  _drawHotTrees(ctx, data, liveMap, colors.treeStroke)
  _drawHotRels(ctx, data, liveMap, colors.relStroke, mids)
  ctx.restore()
  return mids
}

function _viewRect(vp: Viewport, pad: number, w: number, h: number): WorldRect {
  const inv = 1 / (vp.scale || 1)
  return {
    minX: (-pad - vp.x) * inv - CULL_PAD,
    minY: (-pad - vp.y) * inv - CULL_PAD,
    maxX: (w + pad - vp.x) * inv + CULL_PAD,
    maxY: (h + pad - vp.y) * inv + CULL_PAD,
  }
}

function _drawTrees(
  ctx: CanvasRenderingContext2D,
  edges: readonly TreeEdge[],
  skipIds: ReadonlySet<string>,
  view: WorldRect,
  color: string,
): void {
  if (edges.length === 0) {
    return
  }
  ctx.strokeStyle = color
  ctx.lineWidth = TREE_W
  ctx.lineCap = CAP_ROUND
  ctx.setLineDash([])
  for (const edge of edges) {
    if (skipIds.size > 0 && (skipIds.has(edge.fromId) || skipIds.has(edge.toId))) {
      continue
    }
    if (_boxVisible(edge.maskBox, view)) {
      ctx.stroke(pathFromD(edge.d))
    }
  }
}

function _drawRels(
  ctx: CanvasRenderingContext2D,
  rels: readonly RelLine[],
  skipIds: ReadonlySet<string>,
  view: WorldRect,
  color: string,
): void {
  if (rels.length === 0) {
    return
  }
  const visible: RelLine[] = []
  for (const rel of rels) {
    if (skipIds.size > 0 && (skipIds.has(rel.fromId) || skipIds.has(rel.toId))) {
      continue
    }
    if (_relVisible(rel, view)) {
      visible.push(rel)
    }
  }
  if (visible.length === 0) {
    return
  }
  ctx.strokeStyle = color
  ctx.lineWidth = REL_W
  ctx.lineCap = CAP_ROUND
  ctx.lineJoin = JOIN_ROUND
  ctx.setLineDash([DASH_A, DASH_B])
  for (const rel of visible) {
    ctx.stroke(pathFromD(rel.d))
  }
  ctx.setLineDash([])
  ctx.beginPath()
  for (const rel of visible) {
    _addArrow(ctx, rel.end, rel.endAng)
  }
  ctx.stroke()
}

function _drawHotTrees(
  ctx: CanvasRenderingContext2D,
  data: StaticData,
  liveMap: ReadonlyMap<string, NodeBox>,
  color: string,
): void {
  ctx.strokeStyle = color
  ctx.lineWidth = TREE_W
  ctx.lineCap = CAP_ROUND
  ctx.setLineDash([])
  for (const edge of data.treeEdges) {
    if (!liveMap.has(edge.fromId) && !liveMap.has(edge.toId)) {
      continue
    }
    const from = _spotOf(data.spots, edge.fromId, liveMap)
    const to = _spotOf(data.spots, edge.toId, liveMap)
    if (!from || !to) {
      continue
    }
    const sx = from.x + from.w
    const sy = from.y + from.h * HALF
    const ex = to.x
    const ey = to.y + to.h * HALF
    const cx = sx + (ex - sx) * HALF
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.bezierCurveTo(cx, sy, cx, ey, ex, ey)
    ctx.stroke()
  }
}

function _drawHotRels(
  ctx: CanvasRenderingContext2D,
  data: StaticData,
  liveMap: ReadonlyMap<string, NodeBox>,
  color: string,
  mids: Map<string, Point>,
): void {
  ctx.strokeStyle = color
  ctx.lineWidth = REL_W
  ctx.lineCap = CAP_ROUND
  ctx.lineJoin = JOIN_ROUND
  for (const rel of data.relEdges) {
    if (!liveMap.has(rel.fromId) && !liveMap.has(rel.toId)) {
      continue
    }
    const from = _spotOf(data.spots, rel.fromId, liveMap)
    const to = _spotOf(data.spots, rel.toId, liveMap)
    if (!from || !to) {
      continue
    }
    const ends = relEnds(from, to, data.spots)
    mids.set(rel.id, ends.mid)
    ctx.setLineDash([DASH_A, DASH_B])
    ctx.stroke(new Path2D(ends.d))
    ctx.setLineDash([])
    ctx.beginPath()
    _addArrow(ctx, ends.end, ends.endAng)
    ctx.stroke()
  }
}

function _spotOf(
  spots: ReadonlyMap<string, NodeSpot>,
  id: string,
  liveMap: ReadonlyMap<string, NodeBox>,
): NodeSpot | undefined {
  const base = spots.get(id)
  if (!base) {
    return undefined
  }
  const ov = liveMap.get(id)
  if (!ov) {
    return base
  }
  return {
    ...base,
    x: ov.x,
    y: ov.y,
    w: ov.w,
    h: ov.h,
  }
}

function _addArrow(ctx: CanvasRenderingContext2D, end: Point, ang: number): void {
  ctx.moveTo(end.x - ARROW_LEN * Math.cos(ang - ARROW_ANG), end.y - ARROW_LEN * Math.sin(ang - ARROW_ANG))
  ctx.lineTo(end.x, end.y)
  ctx.lineTo(end.x - ARROW_LEN * Math.cos(ang + ARROW_ANG), end.y - ARROW_LEN * Math.sin(ang + ARROW_ANG))
}

function _relVisible(rel: RelLine, view: WorldRect): boolean {
  const minX = Math.min(rel.start.x, rel.mid.x, rel.end.x)
  const maxX = Math.max(rel.start.x, rel.mid.x, rel.end.x)
  const minY = Math.min(rel.start.y, rel.mid.y, rel.end.y)
  const maxY = Math.max(rel.start.y, rel.mid.y, rel.end.y)
  return maxX >= view.minX && minX <= view.maxX && maxY >= view.minY && minY <= view.maxY
}

function _boxVisible(box: NodeBox, view: WorldRect): boolean {
  return box.x + box.w >= view.minX && box.x <= view.maxX && box.y + box.h >= view.minY && box.y <= view.maxY
}
