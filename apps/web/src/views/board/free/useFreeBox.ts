import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { NodeBox } from '@/domain/board'
import { RESIZE_DIR, snapMove, snapResize } from '@/domain/tree/guides'
import type { GuideLine, LiveBox, ResizeDir } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'
import type { Viewport } from '@/domain/tree/viewport'

export type { LiveBox }

export interface FreeBoxIn {
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly viewport: Viewport
  readonly onPlace: (nodeId: string, x: number, y: number) => void
  readonly onResize: (nodeId: string, box: NodeBox) => void
  readonly onResetSize: (nodeId: string) => void
}

export interface FreeBoxOut {
  readonly liveBox: LiveBox | null
  readonly guides: readonly GuideLine[]
  readonly onResizeDown: (nodeId: string, dir: ResizeDir, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onResetSize: (nodeId: string) => void
  readonly startFreeDrag: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
}

const OP_KIND = Object.freeze({
  MOVE: 'move',
  RESIZE: 'resize',
} as const)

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
  lastBox: NodeBox
  moved: boolean
}

const EV_MOVE = 'pointermove'
const EV_UP = 'pointerup'
const EV_CANCEL = 'pointercancel'
const MIN_W = 84
const MIN_H = 44
const MIN_DRAG = 4

// 处理自由画布节点的 4 角缩放与自由坐标拖拽，实时计算 draw.io 式淡蓝对齐标线
export function useFreeBox(input: FreeBoxIn): FreeBoxOut {
  const [liveBox, setLiveBox] = useState<LiveBox | null>(null)
  const [guides, setGuides] = useState<readonly GuideLine[]>([])
  const opRef = useRef<ActiveOp | null>(null)
  const inRef = useRef(input)
  inRef.current = input

  const onResizeDown = useCallback(
    (id: string, dir: ResizeDir, ev: ReactPointerEvent<HTMLElement>): void => {
      ev.stopPropagation()
      const op = _beginOp(inRef.current.spots, id, OP_KIND.RESIZE, dir, ev)
      if (!op) {
        return
      }
      opRef.current = op
      setLiveBox({ id, box: op.origin, resizing: true })
    },
    [],
  )

  const startFreeDrag = useCallback(
    (id: string, ev: ReactPointerEvent<HTMLElement>): void => {
      const op = _beginOp(inRef.current.spots, id, OP_KIND.MOVE, RESIZE_DIR.SE, ev)
      if (op) {
        opRef.current = op
      }
    },
    [],
  )

  _useBoxEvents(opRef, inRef, setLiveBox, setGuides)

  return {
    liveBox,
    guides,
    onResizeDown,
    onResetSize: input.onResetSize,
    startFreeDrag,
  }
}

function _beginOp(
  spots: ReadonlyMap<string, NodeSpot>,
  id: string,
  mode: OpKind,
  dir: ResizeDir,
  ev: ReactPointerEvent<HTMLElement>,
): ActiveOp | null {
  const spot = spots.get(id)
  if (!spot) {
    return null
  }
  const origin: NodeBox = { x: spot.x, y: spot.y, w: spot.w, h: spot.h }
  return {
    mode,
    id,
    dir,
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    origin,
    others: _otherBoxes(spots, id),
    lastBox: origin,
    moved: false,
  }
}

function _useBoxEvents(
  opRef: { current: ActiveOp | null },
  inRef: { readonly current: FreeBoxIn },
  setLiveBox: (next: LiveBox | null) => void,
  setGuides: (next: readonly GuideLine[]) => void,
): void {
  useEffect(() => {
    const onMove = (ev: PointerEvent): void => _stepOp(opRef.current, inRef.current, ev, setLiveBox, setGuides)
    const onUp = (ev: PointerEvent): void => _endOp(opRef, inRef.current, ev, setLiveBox, setGuides)
    window.addEventListener(EV_MOVE, onMove, { passive: false })
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_CANCEL, onUp)
    return () => {
      window.removeEventListener(EV_MOVE, onMove)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_CANCEL, onUp)
    }
  }, [opRef, inRef, setLiveBox, setGuides])
}

function _stepOp(
  op: ActiveOp | null,
  input: FreeBoxIn,
  ev: PointerEvent,
  setLiveBox: (next: LiveBox | null) => void,
  setGuides: (next: readonly GuideLine[]) => void,
): void {
  if (!op || op.pointerId !== ev.pointerId) {
    return
  }
  if (!op.moved && Math.hypot(ev.clientX - op.startX, ev.clientY - op.startY) < MIN_DRAG) {
    return
  }
  op.moved = true
  ev.preventDefault()
  const scale = input.viewport.scale || 1
  const dx = (ev.clientX - op.startX) / scale
  const dy = (ev.clientY - op.startY) / scale
  const raw = op.mode === OP_KIND.MOVE ? _moveBox(op.origin, dx, dy) : _resizeBox(op.origin, op.dir, dx, dy)
  const snapped = op.mode === OP_KIND.MOVE
    ? snapMove(raw, op.others, scale, ev.altKey)
    : snapResize(raw, op.dir, op.others, scale, ev.altKey)
  op.lastBox = snapped.box
  setLiveBox({ id: op.id, box: snapped.box, resizing: op.mode === OP_KIND.RESIZE })
  setGuides(snapped.guides)
}

function _endOp(
  opRef: { current: ActiveOp | null },
  input: FreeBoxIn,
  ev: PointerEvent,
  setLiveBox: (next: LiveBox | null) => void,
  setGuides: (next: readonly GuideLine[]) => void,
): void {
  const op = opRef.current
  if (!op || op.pointerId !== ev.pointerId) {
    return
  }
  opRef.current = null
  setLiveBox(null)
  setGuides([])
  if (!op.moved) {
    return
  }
  if (op.mode === OP_KIND.RESIZE) {
    input.onResize(op.id, op.lastBox)
  } else {
    input.onPlace(op.id, op.lastBox.x, op.lastBox.y)
  }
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
    const nextW = Math.max(MIN_W, origin.w - dx)
    x = origin.x + (origin.w - nextW)
    w = nextW
  } else {
    w = Math.max(MIN_W, origin.w + dx)
  }
  if (dir === RESIZE_DIR.NW || dir === RESIZE_DIR.NE) {
    const nextH = Math.max(MIN_H, origin.h - dy)
    y = origin.y + (origin.h - nextH)
    h = nextH
  } else {
    h = Math.max(MIN_H, origin.h + dy)
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
}
