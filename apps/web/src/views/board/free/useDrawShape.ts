import { useCallback, useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import type { BoardScene } from '@/components/board/live/BoardScene'
import type { NodeBox, Point } from '@/domain/board'
import { snapCorner } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'
import { screenToWorld } from '@/domain/tree/viewport'
import type { Viewport } from '@/domain/tree/viewport'

export interface DrawShapeIn {
  readonly shape: NodeShape | null
  readonly locked: boolean
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly getVp: () => Viewport
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly scene: BoardScene
  readonly onCommit: (shape: NodeShape, box: NodeBox) => void
  readonly onResetTool: () => void
}

interface DrawSess {
  readonly shape: NodeShape
  readonly pointerId: number
  readonly hostBox: NodeBox
  readonly vp: Viewport
  readonly startScr: Point
  readonly startWld: Point
  readonly others: readonly NodeBox[]
  lastScr: Point
  lastWld: Point
  shiftKey: boolean
  altKey: boolean
  box: NodeBox
  moved: boolean
  rafId: number
}

const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'
const EV_KEY = 'keydown'
const KEY_ESC = 'Escape'
const MIN_DRAG = 4
const SIZE_MIN = 44
const SIZE_MAX = 2400
const CTRL_SEL = 'button, input, textarea, .canvas-dock, .dock-sub, .board-tools, .board-zoom'

// 起点锁死拖拽绘形：落笔位置始终为固定起始角，四方向拖大小均不偏移，实时绘制预览框
export function useDrawShape(input: DrawShapeIn): (ev: ReactPointerEvent<HTMLDivElement>) => void {
  const sessRef = useRef<DrawSess | null>(null)
  const inRef = useRef(input)
  inRef.current = input

  const onDrawDown = useCallback((ev: ReactPointerEvent<HTMLDivElement>): void => {
    const cur = inRef.current
    if (!cur.shape || ev.button !== 0 || _isCtrl(ev.target)) {
      return
    }
    const rect = cur.canvasRef.current?.getBoundingClientRect()
    if (!rect) {
      return
    }
    ev.preventDefault()
    ev.stopPropagation()
    const hostBox: NodeBox = { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
    const vp = cur.getVp()
    const startScr: Point = { x: ev.clientX, y: ev.clientY }
    const startWld = screenToWorld(startScr, hostBox, vp)
    cur.scene.syncSize()
    cur.scene.setVp(vp)
    sessRef.current = {
      shape: cur.shape,
      pointerId: ev.pointerId,
      hostBox,
      vp,
      startScr,
      startWld,
      others: _allBoxes(cur.spots),
      lastScr: startScr,
      lastWld: startWld,
      shiftKey: ev.shiftKey,
      altKey: ev.altKey,
      box: { x: Math.round(startWld.x), y: Math.round(startWld.y), w: 1, h: 1 },
      moved: false,
      rafId: 0,
    }
  }, [])

  _useDrawEvents(sessRef, inRef)
  return onDrawDown
}

function _useDrawEvents(
  sessRef: { current: DrawSess | null },
  inRef: { readonly current: DrawShapeIn },
): void {
  useEffect(() => {
    const onMove = (ev: PointerEvent): void => _queueDraw(sessRef.current, inRef.current, ev)
    const onUp = (ev: PointerEvent): void => _endDraw(sessRef, inRef.current, ev, false)
    const onCancel = (ev: PointerEvent): void => _endDraw(sessRef, inRef.current, ev, true)
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === KEY_ESC && sessRef.current) {
        _abortDraw(sessRef, inRef.current)
      }
    }
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_CANCEL, onCancel)
    window.addEventListener(EV_KEY, onKey)
    return () => {
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_CANCEL, onCancel)
      window.removeEventListener(EV_KEY, onKey)
    }
  }, [sessRef, inRef])
}

function _queueDraw(sess: DrawSess | null, input: DrawShapeIn, ev: PointerEvent): void {
  if (!sess || sess.pointerId !== ev.pointerId) {
    return
  }
  sess.lastScr = { x: ev.clientX, y: ev.clientY }
  sess.shiftKey = ev.shiftKey
  sess.altKey = ev.altKey
  if (!sess.moved && Math.hypot(ev.clientX - sess.startScr.x, ev.clientY - sess.startScr.y) < MIN_DRAG) {
    return
  }
  sess.moved = true
  ev.preventDefault()
  if (sess.rafId) {
    return
  }
  sess.rafId = requestAnimationFrame(() => {
    sess.rafId = 0
    _paintDraw(sess, input)
  })
}

function _paintDraw(sess: DrawSess, input: DrawShapeIn): void {
  const rawPt = screenToWorld(sess.lastScr, sess.hostBox, sess.vp)
  const curPt = _limitPt(sess.startWld, rawPt, sess.shiftKey)
  sess.lastWld = curPt
  const snapped = snapCorner(sess.startWld, curPt, sess.others, sess.vp.scale || 1, sess.altKey)
  sess.box = snapped.box
  input.scene.setShape({ shape: sess.shape, box: snapped.box })
  input.scene.setGuides(snapped.guides)
  input.scene.flushNow()
}

function _endDraw(
  sessRef: { current: DrawSess | null },
  input: DrawShapeIn,
  ev: PointerEvent,
  cancelled: boolean,
): void {
  const sess = sessRef.current
  if (!sess || sess.pointerId !== ev.pointerId) {
    return
  }
  if (sess.rafId) {
    cancelAnimationFrame(sess.rafId)
    sess.rafId = 0
    if (sess.moved && !cancelled) {
      _paintDraw(sess, input)
    }
  }
  sessRef.current = null
  input.scene.setShape(null)
  input.scene.setGuides([])
  input.scene.flushNow()
  if (cancelled || !sess.moved) {
    return
  }
  input.onCommit(sess.shape, _anchorMin(sess.startWld, sess.lastWld, sess.box))
  if (!input.locked) {
    input.onResetTool()
  }
}

function _abortDraw(sessRef: { current: DrawSess | null }, input: DrawShapeIn): void {
  const sess = sessRef.current
  if (sess?.rafId) {
    cancelAnimationFrame(sess.rafId)
  }
  sessRef.current = null
  input.scene.setShape(null)
  input.scene.setGuides([])
  input.scene.flushNow()
  input.onResetTool()
}

function _limitPt(start: Point, cur: Point, square: boolean): Point {
  let dx = Math.max(-SIZE_MAX, Math.min(SIZE_MAX, cur.x - start.x))
  let dy = Math.max(-SIZE_MAX, Math.min(SIZE_MAX, cur.y - start.y))
  if (square) {
    const side = Math.min(SIZE_MAX, Math.max(Math.abs(dx), Math.abs(dy)))
    dx = dx < 0 ? -side : side
    dy = dy < 0 ? -side : side
  }
  return { x: start.x + dx, y: start.y + dy }
}

// 最小尺寸保底时仍从起始点向外延伸，保证落笔角永不漂移
function _anchorMin(start: Point, end: Point, box: NodeBox): NodeBox {
  const sx = Math.round(start.x)
  const sy = Math.round(start.y)
  const w = _clamp(box.w, SIZE_MIN, SIZE_MAX)
  const h = _clamp(box.h, SIZE_MIN, SIZE_MAX)
  const x = end.x < start.x ? sx - w : sx
  const y = end.y < start.y ? sy - h : sy
  return { x, y, w, h }
}

function _allBoxes(spots: ReadonlyMap<string, NodeSpot>): NodeBox[] {
  const out: NodeBox[] = []
  for (const spot of spots.values()) {
    if (!spot.frameHead) {
      out.push({ x: spot.x, y: spot.y, w: spot.w, h: spot.h })
    }
  }
  return out
}

function _clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)))
}

function _isCtrl(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(CTRL_SEL))
}
