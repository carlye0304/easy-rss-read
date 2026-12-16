import type { InkStroke } from '@easy-rss/shared'
import { paintFx } from '@/components/board/live/boardFx'
import type { EraserRing, FxState, ShapeDraft } from '@/components/board/live/boardFx'
import { hitRelEdge, paintBase, paintHot } from '@/components/board/live/boardPaint'
import type { LiveOverride, StaticData, ThemeInk } from '@/components/board/live/boardPaint'
import {
  DOUBLE,
  OVERSCAN,
  beginFrame,
  cacheHotLabels,
  fitsOverscan,
  moveHotLabels,
  resetHotLabels,
  sizeCanvas,
  transformBase,
  withAlpha,
} from '@/components/board/live/boardSceneDom'
import type { HotLabel } from '@/components/board/live/boardSceneDom'
import type { NodeBox, Point } from '@/domain/board'
import type { GuideLine } from '@/domain/tree/guides'
import type { NodeSpot, TreeEdge } from '@/domain/tree/layout'
import { INIT_VIEWPORT, screenToWorld } from '@/domain/tree/viewport'
import type { RelLine, Viewport, WireLine } from '@/domain/tree/viewport'

const EMPTY_DATA: StaticData = Object.freeze({
  spots: new Map(),
  treeEdges: [],
  relEdges: [],
  strokes: [],
})
const EMPTY_FX: FxState = Object.freeze({
  guides: [],
  wire: null,
  shape: null,
  marquee: null,
  eraser: null,
})
const EMPTY_SET: ReadonlySet<string> = new Set()
const PROP_INK2 = '--ink-2'
const PROP_ACCENT = '--accent'
const DEF_INK = '#8E9BAE'
const DEF_ACCENT = '#7AA2F7'
const REL_ALPHA = 0.52
const TREE_ALPHA = 0.45
const HIT_SCREEN = 12

// 双层 Canvas2D 场景引擎：拖拽只重绘 1-3 条热边、平移缩放走 GPU 过扫描缓存、连线标签纯 transform 零布局
export class BoardScene {
  private host: HTMLDivElement | null = null
  private world: HTMLDivElement | null = null
  private baseEl: HTMLCanvasElement | null = null
  private fxEl: HTMLCanvasElement | null = null
  private vp: Viewport = INIT_VIEWPORT
  private bakedVp: Viewport | null = null
  private data: StaticData = EMPTY_DATA
  private live: LiveOverride | null = null
  private liveId: string | null = null
  private hotLabels = new Map<string, HotLabel>()
  private hiddenInk: ReadonlySet<string> = EMPTY_SET
  private fx: FxState = EMPTY_FX
  private dirtyBase = false
  private dirtyFx = false
  private rafId = 0
  private width = 0
  private height = 0
  private dpr = 1
  private colors: ThemeInk = { relStroke: DEF_INK, treeStroke: DEF_INK, accent: DEF_ACCENT }

  mount(
    host: HTMLDivElement | null,
    world: HTMLDivElement | null,
    baseEl: HTMLCanvasElement | null,
    fxEl: HTMLCanvasElement | null,
  ): void {
    this.host = host
    this.world = world
    this.baseEl = baseEl
    this.fxEl = fxEl
    this.syncSize()
    this.refreshColors()
    this._schedule(true, true)
  }

  syncSize(): void {
    if (!this.host) {
      return
    }
    const w = Math.max(1, Math.round(this.host.clientWidth))
    const h = Math.max(1, Math.round(this.host.clientHeight))
    const dpr = Math.max(1, window.devicePixelRatio || 1)
    if (w === this.width && h === this.height && dpr === this.dpr) {
      return
    }
    this.width = w
    this.height = h
    this.dpr = dpr
    sizeCanvas(this.baseEl, w + OVERSCAN * DOUBLE, h + OVERSCAN * DOUBLE, dpr)
    sizeCanvas(this.fxEl, w, h, dpr)
    this.bakedVp = null
    this._schedule(true, true)
  }

  refreshColors(): void {
    const cs = getComputedStyle(document.documentElement)
    const ink2 = cs.getPropertyValue(PROP_INK2).trim() || DEF_INK
    const accent = cs.getPropertyValue(PROP_ACCENT).trim() || DEF_ACCENT
    this.colors = {
      relStroke: withAlpha(ink2, REL_ALPHA),
      treeStroke: withAlpha(ink2, TREE_ALPHA),
      accent,
    }
    this._schedule(true, true)
  }

  setStatic(
    spots: ReadonlyMap<string, NodeSpot>,
    treeEdges: readonly TreeEdge[],
    relEdges: readonly RelLine[],
  ): void {
    if (this.data.spots === spots && this.data.treeEdges === treeEdges && this.data.relEdges === relEdges) {
      return
    }
    this.data = { ...this.data, spots, treeEdges, relEdges }
    this._schedule(true, this.live !== null)
  }

  setStrokes(strokes: readonly InkStroke[]): void {
    if (this.data.strokes === strokes) {
      return
    }
    this.data = { ...this.data, strokes }
    this._schedule(true, false)
  }

  setHiddenInk(hidden: ReadonlySet<string>): void {
    if (this.hiddenInk === hidden || (this.hiddenInk.size === 0 && hidden.size === 0)) {
      return
    }
    this.hiddenInk = hidden
    this._schedule(true, false)
  }

  setVp(next: Viewport, live = false): void {
    this.vp = next
    if (!this.dirtyBase && this.bakedVp && _sameVp(this.bakedVp, next)) {
      if (this.baseEl) {
        this.baseEl.style.transform = ''
      }
      this._syncFxOnly()
      return
    }
    if (live && this.bakedVp && fitsOverscan(this.bakedVp, next, this.width, this.height)) {
      transformBase(this.baseEl, this.bakedVp, next)
      this._syncFxOnly()
      return
    }
    this._schedule(true, this.live !== null || _hasFx(this.fx))
  }

  private _syncFxOnly(): void {
    if (this.live !== null || _hasFx(this.fx)) {
      this._schedule(false, true)
    }
  }

  setLiveNode(live: LiveOverride | null): void {
    const nextId = live?.id ?? null
    const idChanged = nextId !== this.liveId
    this.live = live
    if (idChanged) {
      resetHotLabels(this.hotLabels)
      this.hotLabels = nextId ? cacheHotLabels(this.world, this.data.relEdges, nextId) : new Map()
      this.liveId = nextId
      this._schedule(true, true)
      return
    }
    this._schedule(false, true)
  }

  setGuides(guides: readonly GuideLine[]): void {
    this.fx = { ...this.fx, guides }
    this._schedule(false, true)
  }

  setWire(wire: WireLine | null): void {
    this.fx = { ...this.fx, wire }
    this._schedule(false, true)
  }

  setShape(shape: ShapeDraft | null): void {
    this.fx = { ...this.fx, shape }
    this._schedule(false, true)
  }

  setMarquee(marquee: NodeBox | null): void {
    this.fx = { ...this.fx, marquee }
    this._schedule(false, true)
  }

  setEraser(eraser: EraserRing | null): void {
    this.fx = { ...this.fx, eraser }
    this._schedule(false, true)
  }

  hitRel(client: Point): RelLine | null {
    const rect = this.host?.getBoundingClientRect()
    if (!rect) {
      return null
    }
    const worldPt = screenToWorld(client, { x: rect.left, y: rect.top, w: rect.width, h: rect.height }, this.vp)
    const tol = HIT_SCREEN / (this.vp.scale || 1)
    return hitRelEdge(worldPt, this.data.relEdges, tol)
  }

  flushNow(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
    this._flush()
  }

  dispose(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
  }

  private _schedule(base: boolean, fx: boolean): void {
    this.dirtyBase = this.dirtyBase || base
    this.dirtyFx = this.dirtyFx || fx
    if (this.rafId) {
      return
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0
      this._flush()
    })
  }

  private _flush(): void {
    if (this.dirtyBase) {
      this.dirtyBase = false
      const bw = this.width + OVERSCAN * DOUBLE
      const bh = this.height + OVERSCAN * DOUBLE
      const ctx = beginFrame(this.baseEl, bw, bh, this.dpr)
      if (ctx) {
        if (this.baseEl) {
          this.baseEl.style.transform = ''
        }
        this.bakedVp = this.vp
        paintBase(ctx, {
          vp: this.vp,
          pad: OVERSCAN,
          w: this.width,
          h: this.height,
          data: this.data,
          skipId: this.liveId,
          hiddenInk: this.hiddenInk,
          colors: this.colors,
        })
      }
    }
    if (this.dirtyFx) {
      this.dirtyFx = false
      const ctx = beginFrame(this.fxEl, this.width, this.height, this.dpr)
      if (ctx) {
        if (this.live) {
          const mids = paintHot(ctx, { vp: this.vp, data: this.data, live: this.live, colors: this.colors })
          moveHotLabels(this.hotLabels, mids)
        }
        paintFx(ctx, this.vp, this.fx, this.colors.accent)
      }
    }
  }
}

function _hasFx(fx: FxState): boolean {
  return fx.guides.length > 0 || fx.wire !== null || fx.shape !== null || fx.marquee !== null || fx.eraser !== null
}

function _sameVp(a: Viewport, b: Viewport): boolean {
  return a.x === b.x && a.y === b.y && a.scale === b.scale
}
