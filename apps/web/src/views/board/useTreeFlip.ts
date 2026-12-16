import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { Size } from '@/domain/board'
import { SHEET_VIEW } from '@/domain/route'
import type { SheetView } from '@/domain/route'
import type { MapLayout } from '@/domain/tree/layout'
import { INIT_VIEWPORT, centerOnSpot, fitViewport, zoomAround } from '@/domain/tree/viewport'
import type { Viewport } from '@/domain/tree/viewport'
import { findDomNode, isReducedMotion, readNodeRects, runWorldFlip } from '@/views/board/flipDom'

export interface FlipIn {
  readonly boardId: string | null
  readonly view: SheetView
  readonly focusId: string | null
  readonly pulseId: string | null
  readonly pulseSeq: number
  readonly layout: MapLayout
  readonly treeSig: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly onLiveVp?: (vp: Viewport, live: boolean) => void
}

export interface FlipOut {
  readonly viewport: Viewport
  readonly getVp: () => Viewport
  readonly setViewport: (next: Viewport, animMs?: number) => void
  readonly liveVp: (next: Viewport) => void
  readonly commitVp: () => void
  readonly panMs: number
  readonly canvasSize: Size
  readonly pulsedId: string | null
  readonly captureFlip: () => void
  readonly fitNow: (animMs?: number) => void
  readonly zoomStep: (zoomIn: boolean) => void
}

const RESIZE_OBS = 'ResizeObserver'
const FLIP_MS = 420
const PULSE_MS = 640
const ZOOM_MS = 200
const ZOOM_IN_K = 1.18
const ZOOM_OUT_K = 0.84
const HALF = 0.5
const SCROLL_CENTER = 'center'
const SCROLL_SMOOTH = 'smooth'
const SCROLL_AUTO = 'auto'
const TRANS_NONE = 'none'
const ZERO_SIZE: Size = Object.freeze({ w: 0, h: 0 })

export function useTreeFlip(input: FlipIn): FlipOut {
  const [viewport, setVp] = useState<Viewport>(INIT_VIEWPORT)
  const [panMs, setPanMs] = useState(0)
  const [canvasSize, setCanvasSize] = useState<Size>(ZERO_SIZE)
  const [pulsedId, setPulsedId] = useState<string | null>(null)
  const inRef = useRef(input)
  inRef.current = input
  const vpRef = useRef<Viewport>(INIT_VIEWPORT)
  const rectsRef = useRef<Map<string, DOMRect>>(new Map())
  const prevViewRef = useRef<SheetView>(input.view)
  const fitKeyRef = useRef('')

  const setViewport = useCallback((next: Viewport, animMs = 0): void => {
    vpRef.current = next
    inRef.current.onLiveVp?.(next, false)
    setPanMs(animMs)
    setVp(next)
  }, [])
  const live = _useLiveVp(input.worldRef, vpRef, setPanMs, setVp, input.onLiveVp)
  const captureFlip = useCallback((): void => { rectsRef.current = readNodeRects(inRef.current.worldRef.current) }, [])
  const fitNow = useCallback((animMs = 0): void => _fitCanvas(inRef.current, setViewport, animMs), [setViewport])
  const zoomStep = useCallback((zoomIn: boolean): void => _stepZoom(inRef.current.canvasRef.current, vpRef, zoomIn, setViewport), [setViewport])

  _useCanvasSize(input.canvasRef, input.view, setCanvasSize)
  _useAutoFit(input, canvasSize, fitKeyRef, fitNow)
  _useFlipEffect(input, viewport.scale, rectsRef, prevViewRef)
  _usePulseEffect(inRef, input.pulseSeq, setViewport, setPulsedId)

  return {
    viewport,
    ...live,
    setViewport,
    panMs,
    canvasSize,
    pulsedId,
    captureFlip,
    fitNow,
    zoomStep,
  }
}

function _useLiveVp(
  worldRef: RefObject<HTMLDivElement | null>,
  vpRef: RefObject<Viewport>,
  setPanMs: (ms: number) => void,
  setVp: (next: Viewport) => void,
  onLiveVp?: (vp: Viewport, live: boolean) => void,
): Pick<FlipOut, 'getVp' | 'liveVp' | 'commitVp'> {
  const rafRef = useRef(0)
  const getVp = useCallback((): Viewport => vpRef.current, [vpRef])
  const liveVp = useCallback((next: Viewport): void => {
    vpRef.current = next
    if (rafRef.current) {
      return
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      _applyWorld(worldRef.current, vpRef.current)
      onLiveVp?.(vpRef.current, true)
    })
  }, [worldRef, vpRef, onLiveVp])
  const commitVp = useCallback((): void => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    _applyWorld(worldRef.current, vpRef.current)
    onLiveVp?.(vpRef.current, false)
    setPanMs(0)
    setVp(vpRef.current)
  }, [worldRef, vpRef, setPanMs, setVp, onLiveVp])
  return { getVp, liveVp, commitVp }
}

function _applyWorld(el: HTMLDivElement | null, cur: Viewport): void {
  if (!el) {
    return
  }
  el.style.transition = TRANS_NONE
  el.style.transform = `translate3d(${String(cur.x)}px, ${String(cur.y)}px, 0) scale(${String(cur.scale)})`
}

function _stepZoom(
  el: HTMLDivElement | null,
  vpRef: RefObject<Viewport>,
  zoomIn: boolean,
  setViewport: (next: Viewport, animMs?: number) => void,
): void {
  const origin = { x: (el?.clientWidth ?? 0) * HALF, y: (el?.clientHeight ?? 0) * HALF }
  setViewport(zoomAround(vpRef.current, zoomIn ? ZOOM_IN_K : ZOOM_OUT_K, origin), ZOOM_MS)
}

function _fitCanvas(
  input: FlipIn,
  setViewport: (next: Viewport, animMs?: number) => void,
  animMs: number,
): void {
  const el = input.canvasRef.current
  if (!el || input.view !== SHEET_VIEW.MAP) {
    return
  }
  const size: Size = { w: el.clientWidth, h: el.clientHeight }
  if (size.w > 0 && size.h > 0) {
    setViewport(fitViewport(size, input.layout.bounds), animMs)
  }
}

function _useCanvasSize(
  canvasRef: RefObject<HTMLDivElement | null>,
  view: SheetView,
  setSize: (fn: (prev: Size) => Size) => void,
): void {
  useLayoutEffect(() => {
    const el = canvasRef.current
    if (!el) {
      return undefined
    }
    const sync = (): void => {
      const w = el.clientWidth
      const h = el.clientHeight
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    sync()
    if (!(RESIZE_OBS in globalThis)) {
      return undefined
    }
    const obs = new ResizeObserver(sync)
    obs.observe(el)
    return () => obs.disconnect()
  }, [canvasRef, view, setSize])
}

// 仅切换画板或聚焦分支时自动 Fit，避免首次手绘图形后视口突然跳动
function _useAutoFit(
  input: FlipIn,
  canvasSize: Size,
  fitKeyRef: RefObject<string>,
  fitNow: (animMs?: number) => void,
): void {
  useLayoutEffect(() => {
    if (input.view !== SHEET_VIEW.MAP || canvasSize.w <= 0 || canvasSize.h <= 0) {
      return
    }
    const key = `${input.boardId ?? ''}:${input.focusId ?? ''}`
    if (fitKeyRef.current !== key) {
      fitKeyRef.current = key
      fitNow(0)
    }
  }, [input.boardId, input.focusId, input.view, canvasSize.w, canvasSize.h, fitKeyRef, fitNow])
}

function _useFlipEffect(
  input: FlipIn,
  scale: number,
  rectsRef: RefObject<Map<string, DOMRect>>,
  prevViewRef: RefObject<SheetView>,
): void {
  useLayoutEffect(() => {
    const world = input.worldRef.current
    const oldRects = rectsRef.current
    const viewSwitched = prevViewRef.current !== input.view
    prevViewRef.current = input.view
    if (!world || oldRects.size === 0) {
      return
    }
    const effScale = input.view === SHEET_VIEW.OUTLINE ? 1 : scale || 1
    runWorldFlip(world, oldRects, effScale, viewSwitched)
    rectsRef.current = new Map()
  }, [input.treeSig, input.view, input.focusId, input.worldRef, scale, rectsRef, prevViewRef])
}

function _usePulseEffect(
  inRef: { readonly current: FlipIn },
  pulseSeq: number,
  setViewport: (next: Viewport, animMs?: number) => void,
  setPulsedId: (id: string | null) => void,
): void {
  useEffect(() => {
    const cur = inRef.current
    const id = cur.pulseId
    if (!id || pulseSeq <= 0) {
      return undefined
    }
    _locateTarget(cur, id, setViewport)
    setPulsedId(id)
    const timer = globalThis.setTimeout(() => setPulsedId(null), PULSE_MS)
    return () => globalThis.clearTimeout(timer)
  }, [inRef, pulseSeq, setViewport, setPulsedId])
}

function _locateTarget(
  input: FlipIn,
  nodeId: string,
  setViewport: (next: Viewport, animMs?: number) => void,
): void {
  const canvas = input.canvasRef.current
  const world = input.worldRef.current
  if (!canvas || !world) {
    return
  }
  if (input.view === SHEET_VIEW.OUTLINE) {
    const rowEl = findDomNode(world, nodeId)
    rowEl?.scrollIntoView({
      block: SCROLL_CENTER,
      behavior: isReducedMotion() ? SCROLL_AUTO : SCROLL_SMOOTH,
    })
    return
  }
  const spot = input.layout.spots.get(nodeId)
  if (spot && canvas.clientWidth > 0) {
    const size: Size = { w: canvas.clientWidth, h: canvas.clientHeight }
    const base = fitViewport(size, input.layout.bounds)
    setViewport(centerOnSpot(base, spot, size), isReducedMotion() ? 0 : FLIP_MS)
  }
}
