import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { BoardScene } from '@/components/board/live/BoardScene'
import type { NodeBox } from '@/domain/board'
import { RESIZE_DIR, snapMove, snapResize } from '@/domain/tree/guides'
import type { ResizeDir } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'
import type { Viewport } from '@/domain/tree/viewport'

export interface FreeBoxIn {
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly getVp: () => Viewport
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly scene: BoardScene
  readonly onPlace: (nodeId: string, x: number, y: number) => void
  readonly onResize: (nodeId: string, box: NodeBox) => void
  readonly onResetSize: (nodeId: string) => void
}

export interface FreeBoxOut {
  readonly onResizeDown: (nodeId: string, dir: ResizeDir, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onResetSize: (nodeId: string) => void
  readonly startFreeDrag: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
}

const OP_KIND = Object.freeze({ MOVE: 'move', RESIZE: 'resize' } as const)
type OpKind = (typeof OP_KIND)[keyof typeof OP_KIND]

interface ActiveOp {
  readonly mode: OpKind
  readonly id: string
  readonly dir: ResizeDir
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  readonly origin: NodeBox
  readonly others: readonly NodeBox[]
  readonly nodeEl: HTMLElement | null
  lastX: number
  lastY: number
  altKey: boolean
  lastBox: NodeBox
  moved: boolean
  domMarked: boolean
  rafId: number
}

const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'
const MIN_W = 44
const MIN_H = 44
const MAX_SZ = 2400
const MIN_DRAG = 4
const ATTR_MOVING = 'moving'
const FLAG_ON = '1'
const PX = 'px'

// 120fps 零 React 重渲染拖拽与四角缩放：节点 DOM + 相连边 + 对齐标线在同一 rAF 帧内同步运动，松手零回弹
export function useFreeBox(input: FreeBoxIn): FreeBoxOut {
  const opRef = useRef<ActiveOp | null>(null)
  const inRef = useRef(input)
  inRef.current = input

  const onResizeDown = useCallback(
    (id: string, dir: ResizeDir, ev: ReactPointerEvent<HTMLElement>): void => {
      ev.stopPropagation()
      const op = _beginOp(inRef.current, id, OP_KIND.RESIZE, dir, ev)
      if (op) {
        opRef.current = op
      }
    },
    [],
  )

  const startFreeDrag = useCallback(
    (id: string, ev: ReactPointerEvent<HTMLElement>): void => {
      if (ev.button !== 0) {
        return
      }
      ev.stopPropagation()
      const op = _beginOp(inRef.current, id, OP_KIND.MOVE, RESIZE_DIR.SE, ev)
      if (op) {
        opRef.current = op
      }
    },
    [],
  )

  const onResetSize = useCallback((id: string): void => {
    inRef.current.onResetSize(id)
  }, [])

  _useBoxEvents(opRef, inRef)

  return useMemo(
    () => ({ onResizeDown, onResetSize, startFreeDrag }),
    [onResizeDown, onResetSize, startFreeDrag],
  )
}

function _beginOp(
  input: FreeBoxIn,
  id: string,
  mode: OpKind,
  dir: ResizeDir,
  ev: ReactPointerEvent<HTMLElement>,
): ActiveOp | null {
  const spot = input.spots.get(id)
  if (!spot) {
    return null
  }
  const origin: NodeBox = { x: spot.x, y: spot.y, w: spot.w, h: spot.h }
  const nodeEl = input.worldRef.current?.querySelector<HTMLElement>(`[data-node-id="${id}"]`) ?? null
  return {
    mode,
    id,
    dir,
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    origin,
    others: _otherBoxes(input.spots, id),
    nodeEl,
    lastX: ev.clientX,
    lastY: ev.clientY,
    altKey: ev.altKey,
    lastBox: origin,
    moved: false,
    domMarked: false,
    rafId: 0,
  }
}

function _useBoxEvents(
  opRef: { current: ActiveOp | null },
  inRef: { readonly current: FreeBoxIn },
): void {
  useEffect(() => {
    const onMove = (ev: PointerEvent): void => _queueStep(opRef.current, inRef.current, ev)
    const onUp = (ev: PointerEvent): void => _endOp(opRef, inRef.current, ev)
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_CANCEL, onUp)
    return () => {
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_CANCEL, onUp)
    }
  }, [opRef, inRef])
}

function _queueStep(op: ActiveOp | null, input: FreeBoxIn, ev: PointerEvent): void {
  if (!op || op.pointerId !== ev.pointerId) {
    return
  }
  op.lastX = ev.clientX
  op.lastY = ev.clientY
  op.altKey = ev.altKey
  if (!op.moved && Math.hypot(ev.clientX - op.startX, ev.clientY - op.startY) < MIN_DRAG) {
    return
  }
  op.moved = true
  ev.preventDefault()
  if (op.rafId) {
    return
  }
  op.rafId = requestAnimationFrame(() => {
    op.rafId = 0
    _applyStep(op, input)
  })
}

function _applyStep(op: ActiveOp, input: FreeBoxIn): void {
  const scale = input.getVp().scale || 1
  const dx = (op.lastX - op.startX) / scale
  const dy = (op.lastY - op.startY) / scale
  const raw = op.mode === OP_KIND.MOVE ? _moveBox(op.origin, dx, dy) : _resizeBox(op.origin, op.dir, dx, dy)
  const snapped = op.mode === OP_KIND.MOVE
    ? snapMove(raw, op.others, scale, op.altKey)
    : snapResize(raw, op.dir, op.others, scale, op.altKey)
  op.lastBox = snapped.box
  _syncNodeDom(op, snapped.box)
  input.scene.setLiveNode({ id: op.id, box: snapped.box })
  input.scene.setGuides(snapped.guides)
  input.scene.flushNow()
}

function _syncNodeDom(op: ActiveOp, box: NodeBox): void {
  if (!op.nodeEl) {
    return
  }
  const tx = box.x - op.origin.x
  const ty = box.y - op.origin.y
  if (!op.domMarked) {
    op.domMarked = true
    op.nodeEl.dataset[ATTR_MOVING] = FLAG_ON
  }
  op.nodeEl.style.transform = `translate3d(${String(tx)}${PX}, ${String(ty)}${PX}, 0)`
  if (op.mode === OP_KIND.RESIZE) {
    op.nodeEl.style.width = `${String(box.w)}${PX}`
    op.nodeEl.style.height = `${String(box.h)}${PX}`
  }
}

function _endOp(opRef: { current: ActiveOp | null }, input: FreeBoxIn, ev: PointerEvent): void {
  const op = opRef.current
  if (!op || op.pointerId !== ev.pointerId) {
    return
  }
  if (op.rafId) {
    cancelAnimationFrame(op.rafId)
    op.rafId = 0
    if (op.moved) {
      _applyStep(op, input)
    }
  }
  opRef.current = null
  input.scene.setGuides([])
  if (!op.moved) {
    input.scene.setLiveNode(null)
    return
  }
  if (op.mode === OP_KIND.RESIZE) {
    input.onResize(op.id, op.lastBox)
  } else {
    input.onPlace(op.id, op.lastBox.x, op.lastBox.y)
  }
  // 等 React 提交最新 left/top/w/h 后再清临时 transform，彻底消除松手 1 帧闪烁回弹
  requestAnimationFrame(() => {
    if (op.nodeEl) {
      delete op.nodeEl.dataset[ATTR_MOVING]
      op.nodeEl.style.transform = ''
    }
    input.scene.setLiveNode(null)
  })
}

function _otherBoxes(spots: ReadonlyMap<string, NodeSpot>, skipId: string): NodeBox[] {
  const out: NodeBox[] = []
  for (const spot of spots.values()) {
    if (spot.id !== skipId && !spot.frameHead) {
      out.push({ x: spot.x, y: spot.y, w: spot.w, h: spot.h })
    }
  }
  return out
}

function _moveBox(origin: NodeBox, dx: number, dy: number): NodeBox {
  return { x: Math.round(origin.x + dx), y: Math.round(origin.y + dy), w: origin.w, h: origin.h }
}

function _resizeBox(origin: NodeBox, dir: ResizeDir, dx: number, dy: number): NodeBox {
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
