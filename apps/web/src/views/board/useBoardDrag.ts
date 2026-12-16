import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  PointerEvent as ReactPointerEvent,
  RefObject,
  WheelEvent,
} from 'react'
import type { GhostView, InsertBar } from '@/components/board/DragOverlay'
import type { NodeBox, Point } from '@/domain/board'
import { SHEET_VIEW } from '@/domain/route'
import { zoomAround } from '@/domain/tree/viewport'
import type { WireLine } from '@/domain/tree/viewport'
import {
  IDLE_DRAG,
  MODE_KIND,
  commitSession,
  makeSession,
  startNodeMode,
  stepSession,
} from '@/views/board/dragSession'
import type { DragIn, DragSnap, Session } from '@/views/board/dragSession'
import { readNodeRects } from '@/views/board/flipDom'
import { useSpaceHold } from '@/views/board/free/spacePan'

export type { DragIn }

export interface DragOut {
  readonly dragId: string | null
  readonly nestId: string | null
  readonly ghost: GhostView | null
  readonly insertBar: InsertBar | null
  readonly wire: WireLine | null
  readonly marquee: NodeBox | null
  readonly panning: boolean
  readonly shiftOf: (nodeId: string) => number
  readonly swipeOf: (nodeId: string) => number
  readonly onCardDown: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onRowDown: (nodeId: string, fromGrip: boolean, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onWireDown: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onCanvasDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onCanvasClick: () => void
  readonly onWheel: (ev: WheelEvent<HTMLDivElement>) => void
  readonly isSpaceHeld: () => boolean
  readonly cancelDrag: () => void
}

interface DragBag {
  sess: Session | null
  readonly touches: Map<number, Point>
  latest: DragIn
  suppress: boolean
  spaceRef: RefObject<boolean>
  wheelTimer: ReturnType<typeof setTimeout> | null
  wheelRect: DOMRect | null
}

const LONG_PRESS_MS = 330
const TOUCH_TYPE = 'touch'
const BTN_TAG = 'button'
const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'
const WHEEL_IDLE_MS = 110
const WHEEL_PINCH_K = 0.008
const WHEEL_STD_K = 0.0015
const MID_BTN = 1
const TWO_TOUCHES = 2
const SUPPRESS_MS = 60

export function useBoardDrag(input: DragIn): DragOut {
  const [snap, setSnap] = useState<DragSnap>(IDLE_DRAG)
  const spaceRef = useSpaceHold(input.view === SHEET_VIEW.MAP, input.canvasRef)
  const bagRef = useRef<DragBag>({
    sess: null,
    touches: new Map(),
    latest: input,
    suppress: false,
    spaceRef,
    wheelTimer: null,
    wheelRect: null,
  })
  bagRef.current.latest = input
  bagRef.current.spaceRef = spaceRef

  const cancelDrag = useCallback((): void => _abortDrag(bagRef.current, setSnap), [])
  const isSpaceHeld = useCallback((): boolean => bagRef.current.spaceRef.current, [])
  const onWireDown = useCallback((id: string, ev: ReactPointerEvent<HTMLElement>): void => _wireDown(id, ev, bagRef.current), [])
  const onCanvasDown = useCallback((ev: ReactPointerEvent<HTMLDivElement>): void => _canvasDown(ev, bagRef.current), [])
  const onCanvasClick = useCallback((): void => {
    if (!bagRef.current.suppress) { bagRef.current.latest.onClearSel() }
  }, [])
  const onWheel = useCallback((ev: WheelEvent<HTMLDivElement>): void => _handleWheel(ev, bagRef.current), [])

  _useWinPointers(bagRef, setSnap)

  return {
    ...snap,
    shiftOf: (id) => snap.shifts.get(id) ?? 0,
    swipeOf: (id) => (snap.slide?.id === id ? snap.slide.dx : 0),
    onCardDown: (id, ev) => _nodeDown(id, false, ev, bagRef.current, setSnap),
    onRowDown: (id, fromGrip, ev) => _nodeDown(id, !fromGrip, ev, bagRef.current, setSnap),
    onWireDown,
    onCanvasDown,
    onCanvasClick,
    onWheel,
    isSpaceHeld,
    cancelDrag,
  }
}

function _abortDrag(bag: DragBag, setSnap: (fn: (prev: DragSnap) => DragSnap) => void): void {
  if (bag.sess?.timer) {
    clearTimeout(bag.sess.timer)
  }
  bag.sess = null
  bag.touches.clear()
  bag.latest.scene.setWire(null)
  bag.latest.scene.setMarquee(null)
  setSnap(() => IDLE_DRAG)
}

function _wireDown(nodeId: string, ev: ReactPointerEvent<HTMLElement>, bag: DragBag): void {
  if (ev.button !== 0) {
    return
  }
  const start: Point = { x: ev.clientX, y: ev.clientY }
  const sess = makeSession(MODE_KIND.WIRE, ev.pointerId, start, nodeId, bag.latest.getVp())
  sess.active = true
  bag.sess = sess
}

function _nodeDown(
  nodeId: string,
  slidable: boolean,
  ev: ReactPointerEvent<HTMLElement>,
  bag: DragBag,
  setSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  if (ev.button !== 0 || _isButtonHit(ev.target)) {
    return
  }
  const start: Point = { x: ev.clientX, y: ev.clientY }
  const touchSlide = ev.pointerType === TOUCH_TYPE && slidable
  const kind = touchSlide ? MODE_KIND.SLIDE : MODE_KIND.NODE
  const sess = makeSession(kind, ev.pointerId, start, nodeId, bag.latest.getVp())
  if (touchSlide) {
    sess.timer = setTimeout(() => {
      if (bag.sess === sess && !sess.active) {
        sess.kind = MODE_KIND.NODE
        startNodeMode(sess, start, bag.latest, setSnap)
      }
    }, LONG_PRESS_MS)
  }
  bag.sess = sess
}

function _canvasDown(ev: ReactPointerEvent<HTMLDivElement>, bag: DragBag): void {
  const cur = bag.latest
  if (cur.view !== SHEET_VIEW.MAP) {
    return
  }
  if (ev.button === MID_BTN || (ev.button === 0 && bag.spaceRef.current)) {
    ev.preventDefault()
    bag.sess = makeSession(MODE_KIND.PAN, ev.pointerId, { x: ev.clientX, y: ev.clientY }, '', cur.getVp())
    return
  }
  if (!_canStageDown(ev, cur)) {
    return
  }
  const pt: Point = { x: ev.clientX, y: ev.clientY }
  bag.touches.set(ev.pointerId, pt)
  if (bag.touches.size === TWO_TOUCHES) {
    const pinch = makeSession(MODE_KIND.PINCH, ev.pointerId, pt, '', cur.getVp())
    pinch.active = true
    pinch.hostRect = cur.canvasRef.current?.getBoundingClientRect() ?? null
    pinch.pinchDist = _touchDist(bag.touches)
    bag.sess = pinch
    return
  }
  const sess = makeSession(MODE_KIND.MARQUEE, ev.pointerId, pt, '', cur.getVp())
  sess.additive = ev.shiftKey || cur.multi
  sess.targets = readNodeRects(cur.worldRef.current)
  bag.sess = sess
}

function _canStageDown(ev: ReactPointerEvent<HTMLDivElement>, cur: DragIn): boolean {
  if (ev.button !== 0 || cur.shapeActive) {
    return false
  }
  return ev.target === ev.currentTarget || ev.target === cur.worldRef.current
}

function _handleWheel(ev: WheelEvent<HTMLDivElement>, bag: DragBag): void {
  const cur = bag.latest
  if (cur.view !== SHEET_VIEW.MAP) {
    return
  }
  ev.preventDefault()
  const rect = bag.wheelRect ?? cur.canvasRef.current?.getBoundingClientRect() ?? null
  if (!rect) {
    return
  }
  bag.wheelRect = rect
  const rate = ev.ctrlKey ? WHEEL_PINCH_K : WHEEL_STD_K
  const origin: Point = { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
  cur.liveVp(zoomAround(cur.getVp(), Math.exp(-ev.deltaY * rate), origin))
  if (bag.wheelTimer) {
    clearTimeout(bag.wheelTimer)
  }
  bag.wheelTimer = setTimeout(() => {
    bag.wheelTimer = null
    bag.wheelRect = null
    bag.latest.commitVp()
  }, WHEEL_IDLE_MS)
}

function _useWinPointers(
  bagRef: RefObject<DragBag>,
  setSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  useEffect(() => {
    const onMove = (ev: PointerEvent): void => {
      const bag = bagRef.current
      if (bag.touches.has(ev.pointerId)) {
        bag.touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      }
      if (bag.sess) {
        stepSession(bag.sess, ev, bag.touches, bag.latest, setSnap)
      }
    }
    const up = (ev: PointerEvent): void => _finishPointer(ev, false, bagRef.current, setSnap)
    const cancel = (ev: PointerEvent): void => _finishPointer(ev, true, bagRef.current, setSnap)
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, up)
    window.addEventListener(EV_CANCEL, cancel)
    return () => {
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, up)
      window.removeEventListener(EV_CANCEL, cancel)
    }
  }, [bagRef, setSnap])
}

function _finishPointer(
  ev: PointerEvent,
  cancelled: boolean,
  bag: DragBag,
  setSnap: (fn: (prev: DragSnap) => DragSnap) => void,
): void {
  bag.touches.delete(ev.pointerId)
  const sess = bag.sess
  if (!sess || (sess.kind !== MODE_KIND.PINCH && sess.pointerId !== ev.pointerId)) {
    return
  }
  if (sess.timer) {
    clearTimeout(sess.timer)
  }
  bag.sess = null
  if (sess.active) {
    bag.suppress = true
    setTimeout(() => {
      bag.suppress = false
    }, SUPPRESS_MS)
    if (!cancelled) {
      commitSession(sess, bag.latest)
    } else {
      bag.latest.scene.setWire(null)
      bag.latest.scene.setMarquee(null)
    }
  }
  if (sess.kind === MODE_KIND.NODE || sess.kind === MODE_KIND.SLIDE) {
    setSnap(() => IDLE_DRAG)
  }
}

function _touchDist(touches: ReadonlyMap<number, Point>): number {
  const pts = [...touches.values()]
  const a = pts[0]
  const b = pts[1]
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
}

function _isButtonHit(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(BTN_TAG))
}
