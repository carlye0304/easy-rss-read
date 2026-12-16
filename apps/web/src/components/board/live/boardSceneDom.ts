import type { Point } from '@/domain/board'
import type { RelLine, Viewport } from '@/domain/tree/viewport'

export interface HotLabel {
  readonly el: HTMLElement
  readonly ox: number
  readonly oy: number
}

export const OVERSCAN = 240
export const DOUBLE = 2

const CTX_2D = '2d'
const ZOOM_MIN_RATIO = 0.72
const ZOOM_MAX_RATIO = 1.38
const HEX_PREFIX = '#'
const HEX_LEN = 7
const HEX_RADIX = 16
const HEX_R = 3
const HEX_G = 5
const HEX_B = 7

export function fitsOverscan(baked: Viewport, next: Viewport, w: number, h: number): boolean {
  const s = next.scale / (baked.scale || 1)
  if (s < ZOOM_MIN_RATIO || s > ZOOM_MAX_RATIO) {
    return false
  }
  const tx = next.x + OVERSCAN - s * (baked.x + OVERSCAN)
  const ty = next.y + OVERSCAN - s * (baked.y + OVERSCAN)
  const right = -OVERSCAN + tx + s * (w + OVERSCAN * DOUBLE)
  const bottom = -OVERSCAN + ty + s * (h + OVERSCAN * DOUBLE)
  return -OVERSCAN + tx <= 0 && -OVERSCAN + ty <= 0 && right >= w && bottom >= h
}

export function transformBase(el: HTMLCanvasElement | null, baked: Viewport, next: Viewport): void {
  if (!el) {
    return
  }
  const s = next.scale / (baked.scale || 1)
  const tx = next.x + OVERSCAN - s * (baked.x + OVERSCAN)
  const ty = next.y + OVERSCAN - s * (baked.y + OVERSCAN)
  el.style.transform = `translate3d(${String(tx)}px, ${String(ty)}px, 0) scale(${String(s)})`
}

export function cacheHotLabels(
  world: HTMLDivElement | null,
  rels: readonly RelLine[],
  liveIds: ReadonlySet<string>,
): Map<string, HotLabel> {
  const out = new Map<string, HotLabel>()
  if (!world || liveIds.size === 0) {
    return out
  }
  for (const rel of rels) {
    if (!liveIds.has(rel.fromId) && !liveIds.has(rel.toId)) {
      continue
    }
    const el = world.querySelector<HTMLElement>(`[data-rel-id="${rel.id}"]`)
    if (el) {
      out.set(rel.id, { el, ox: rel.mid.x, oy: rel.mid.y })
    }
  }
  return out
}

export function moveHotLabels(cache: ReadonlyMap<string, HotLabel>, mids: ReadonlyMap<string, Point>): void {
  for (const [id, mid] of mids) {
    const item = cache.get(id)
    if (item) {
      const dx = mid.x - item.ox
      const dy = mid.y - item.oy
      item.el.style.transform = `translate3d(calc(-50% + ${String(dx)}px), calc(-50% + ${String(dy)}px), 0)`
    }
  }
}

export function resetHotLabels(cache: ReadonlyMap<string, HotLabel>): void {
  for (const item of cache.values()) {
    item.el.style.transform = ''
  }
}

export function sizeCanvas(el: HTMLCanvasElement | null, w: number, h: number, dpr: number): void {
  if (!el) {
    return
  }
  const pw = Math.round(w * dpr)
  const ph = Math.round(h * dpr)
  if (el.width !== pw || el.height !== ph) {
    el.width = pw
    el.height = ph
  }
}

export function beginFrame(
  el: HTMLCanvasElement | null,
  w: number,
  h: number,
  dpr: number,
): CanvasRenderingContext2D | null {
  const ctx = el?.getContext(CTX_2D) ?? null
  if (!ctx) {
    return null
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return ctx
}

export function withAlpha(hexOrColor: string, alpha: number): string {
  if (!hexOrColor.startsWith(HEX_PREFIX) || hexOrColor.length !== HEX_LEN) {
    return hexOrColor
  }
  const r = Number.parseInt(hexOrColor.slice(1, HEX_R), HEX_RADIX)
  const g = Number.parseInt(hexOrColor.slice(HEX_R, HEX_G), HEX_RADIX)
  const b = Number.parseInt(hexOrColor.slice(HEX_G, HEX_B), HEX_RADIX)
  return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(alpha)})`
}
