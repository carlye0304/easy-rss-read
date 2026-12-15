import { useCallback, useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import { hideLiveBox, paintGuides, showLiveBox } from '@/components/board/live/LiveOverlay'
import type { LiveRefs } from '@/components/board/live/LiveOverlay'
import type { NodeBox, Point } from '@/domain/board'
import { RESIZE_DIR, snapResize } from '@/domain/tree/guides'
import type { ResizeDir } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'
import { screenToWorld } from '@/domain/tree/viewport'
import type { Viewport } from '@/domain/tree/viewport'

export interface DrawShapeIn {
  readonly shape: NodeShape | null
  readonly locked: boolean
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly getVp: () => Viewport
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly liveRefs: LiveRefs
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
const CTRL_SEL = 'button, input, textarea, .canvas-dock, .board-tools, .board-zoom'

// Figma / Excalidraw 风格拖拽绘形控制器：选中工具后在画布拖出任意长宽（0 次 React 重渲染），松手即创建空文本图形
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
    sessRef.current = {
      shape: cur.shape,
      pointerId: ev.pointerId,
      hostBox,
      vp,
      startScr,
      startWld,
      others: _allBoxes(cur.spots),
      lastScr: startScr,
      shiftKey: ev.shiftKey,
      altKey: ev.altKey,
      box: { x: startWld.x, y: startWld.y, w: 0, h: 0 },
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
  const curWld = screenToWorld(sess.lastScr, sess.hostBox, sess.vp)
  const raw = _makeBox(sess.startWld, curWld, sess.shiftKey)
  const dir = _dirOf(sess.startWld, curWld)
  const snapped = snapResize(raw, dir, sess.others, sess.vp.scale || 1, sess.altKey)
  sess.box = snapped.box
  showLiveBox(input.liveRefs, snapped.box, sess.shape)
  paintGuides(input.liveRefs, snapped.guides)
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
  hideLiveBox(input.liveRefs)
  paintGuides(input.liveRefs, [])
  if (cancelled || !sess.moved) {
    return
  }
  const finalBox: NodeBox = {
    x: Math.round(sess.box.x),
    y: Math.round(sess.box.y),
    w: _clamp(sess.box.w, SIZE_MIN, SIZE_MAX),
    h: _clamp(sess.box.h, SIZE_MIN, SIZE_MAX),
  }
  input.onCommit(sess.shape, finalBox)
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
  hideLiveBox(input.liveRefs)
  paintGuides(input.liveRefs, [])
  input.onResetTool()
}

function _makeBox(start: Point, cur: Point, square: boolean): NodeBox {
  let dx = cur.x - start.x
  let dy = cur.y - start.y
  if (square) {
    const side = Math.max(Math.abs(dx), Math.abs(dy))
    dx = dx < 0 ? -side : side
    dy = dy < 0 ? -side : side
  }
  return {
    x: dx < 0 ? start.x + dx : start.x,
    y: dy < 0 ? start.y + dy : start.y,
    w: _clamp(Math.abs(dx), 1, SIZE_MAX),
    h: _clamp(Math.abs(dy), 1, SIZE_MAX),
  }
}

function _dirOf(start: Point, cur: Point): ResizeDir {
  if (cur.x < start.x) {
    return cur.y < start.y ? RESIZE_DIR.NW : RESIZE_DIR.SW
  }
  return cur.y < start.y ? RESIZE_DIR.NE : RESIZE_DIR.SE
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
