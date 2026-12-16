import { useSyncExternalStore } from 'react'
import { INK_TOOL, NODE_SHAPE } from '@easy-rss/shared'
import type { InkScope, InkStroke, NodeShape, StrokePt } from '@easy-rss/shared'
import { dropInk, fetchInk, postInk } from '@/api/boards'
import { CORNER_KIND, DRAW_MODE, INK_COLORS } from '@/domain/ink'
import type { CornerKind, DrawMode } from '@/domain/ink'
import { createStore, useStore } from '@/store/core'

export { CORNER_KIND, DRAW_MODE, INK_COLORS }
export type { CornerKind, DrawMode }

export interface InkSnap {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly corner: CornerKind
  readonly locked: boolean
  readonly color: string
  readonly penW: number
  readonly markerW: number
  readonly eraserR: number
  readonly buckets: Readonly<Record<string, readonly InkStroke[]>>
}

export interface InkToolSnap {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly corner: CornerKind
  readonly locked: boolean
}

interface InkFlight {
  dropped: boolean
}

const DEF_PEN_W = 3.2
const DEF_MARKER_W = 16
const DEF_ERASER_R = 22
const KEY_SEP = ':'
const TEMP_INK_PRE = 'tmp-ink-'
const ALIAS_LIMIT = 512

let inkSeq = 0
const inkFlights = new Map<string, InkFlight>()
const inkAlias = new Map<string, string>()

export const inkStore = createStore<InkSnap>({
  mode: DRAW_MODE.SELECT,
  shape: null,
  corner: CORNER_KIND.ROUND,
  locked: true,
  color: INK_COLORS[2] ?? '#E05A3F',
  penW: DEF_PEN_W,
  markerW: DEF_MARKER_W,
  eraserR: DEF_ERASER_R,
  buckets: {},
})

let cachedTool: InkToolSnap = {
  mode: DRAW_MODE.SELECT,
  shape: null,
  corner: CORNER_KIND.ROUND,
  locked: true,
}

export function useInk(): InkSnap {
  return useStore(inkStore)
}

// 仅订阅工具模式态，完全隔离 buckets 笔迹保存或擦除对 BoardPanel 整树的重渲染
export function useInkTool(): InkToolSnap {
  return useSyncExternalStore(inkStore.sub, _readToolSnap, _readToolSnap)
}

export function setDrawMode(mode: DrawMode): void {
  inkStore.set({ mode, shape: null })
}

export function setShapeTool(shape: NodeShape | null): void {
  if (shape === NODE_SHAPE.CARD || shape === NODE_SHAPE.RECT) {
    const corner = shape === NODE_SHAPE.RECT ? CORNER_KIND.SHARP : CORNER_KIND.ROUND
    inkStore.set({ shape, corner, mode: DRAW_MODE.SELECT })
    return
  }
  inkStore.set({ shape, mode: DRAW_MODE.SELECT })
}

export function setCornerKind(corner: CornerKind): void {
  const cur = inkStore.get().shape
  const isBox = cur === NODE_SHAPE.CARD || cur === NODE_SHAPE.RECT
  const boxShape = corner === CORNER_KIND.SHARP ? NODE_SHAPE.RECT : NODE_SHAPE.CARD
  inkStore.set({ corner, shape: isBox ? boxShape : cur })
}

export function toggleLock(): void {
  inkStore.set({ locked: !inkStore.get().locked })
}

export function setInkColor(color: string): void {
  inkStore.set({ color })
}

export function setPenWidth(penW: number): void {
  inkStore.set({ penW })
}

export function setMarkerWidth(markerW: number): void {
  inkStore.set({ markerW })
}

export function setEraserSize(eraserR: number): void {
  inkStore.set({ eraserR })
}

export function inkKey(scope: InkScope, scopeId: string): string {
  return `${scope}${KEY_SEP}${scopeId}`
}

export async function loadInk(scope: InkScope, scopeId: string): Promise<void> {
  try {
    const res = await fetchInk(scope, scopeId)
    _setBucket(inkKey(scope, scopeId), res.strokes)
  } catch {
    // 离线时保留本地缓存笔迹
  }
}

export async function saveInkStroke(
  scope: InkScope,
  scopeId: string,
  tool: (typeof INK_TOOL)[keyof typeof INK_TOOL],
  points: readonly StrokePt[],
): Promise<void> {
  if (points.length === 0) {
    return
  }
  const snap = inkStore.get()
  const width = tool === INK_TOOL.MARKER ? snap.markerW : snap.penW
  inkSeq += 1
  const tempId = `${TEMP_INK_PRE}${String(inkSeq)}`
  inkFlights.set(tempId, { dropped: false })
  const local: InkStroke = {
    id: tempId,
    scope,
    scopeId,
    tool,
    color: snap.color,
    width,
    points: [...points],
    createdAt: Date.now(),
  }
  const key = inkKey(scope, scopeId)
  _setBucket(key, [...(snap.buckets[key] ?? []), local])
  await _syncSavedInk(key, tempId, local)
}

export async function eraseInkStroke(scope: InkScope, scopeId: string, strokeId: string): Promise<void> {
  const key = inkKey(scope, scopeId)
  const targetId = inkAlias.get(strokeId) ?? strokeId
  const cur = inkStore.get().buckets[key] ?? []
  const removed = cur.find((item) => item.id === targetId || item.id === strokeId)
  _setBucket(key, cur.filter((item) => item.id !== targetId && item.id !== strokeId))
  const flight = inkFlights.get(targetId)
  if (flight) {
    flight.dropped = true
    return
  }
  if (!removed) {
    return
  }
  try {
    await dropInk(scope, scopeId, targetId)
  } catch {
    _restoreStroke(key, removed)
  }
}

export async function eraseInkBatch(
  scope: InkScope,
  scopeId: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) {
    return
  }
  const mapped = ids.map((id) => inkAlias.get(id) ?? id)
  const dropSet = new Set([...ids, ...mapped])
  const key = inkKey(scope, scopeId)
  const cur = inkStore.get().buckets[key] ?? []
  _setBucket(key, cur.filter((item) => !dropSet.has(item.id)))
  const realIds: string[] = []
  for (const id of mapped) {
    const flight = inkFlights.get(id)
    if (flight) {
      flight.dropped = true
    } else {
      realIds.push(id)
    }
  }
  await Promise.allSettled(realIds.map((id) => dropInk(scope, scopeId, id)))
}

export async function undoLastInk(scope: InkScope, scopeId: string): Promise<void> {
  const key = inkKey(scope, scopeId)
  const list = inkStore.get().buckets[key] ?? []
  const last = list[list.length - 1]
  if (last) {
    await eraseInkStroke(scope, scopeId, last.id)
  }
}

function _readToolSnap(): InkToolSnap {
  const cur = inkStore.get()
  const same = cur.mode === cachedTool.mode
    && cur.shape === cachedTool.shape
    && cur.corner === cachedTool.corner
    && cur.locked === cachedTool.locked
  if (same) {
    return cachedTool
  }
  cachedTool = { mode: cur.mode, shape: cur.shape, corner: cur.corner, locked: cur.locked }
  return cachedTool
}

async function _syncSavedInk(key: string, tempId: string, local: InkStroke): Promise<void> {
  try {
    const saved = await postInk(local.scope, local.scopeId, {
      tool: local.tool,
      color: local.color,
      width: local.width,
      points: [...local.points],
    })
    const flight = inkFlights.get(tempId)
    inkFlights.delete(tempId)
    if (inkAlias.size >= ALIAS_LIMIT) {
      inkAlias.clear()
    }
    inkAlias.set(tempId, saved.id)
    if (flight?.dropped) {
      const cur = inkStore.get().buckets[key] ?? []
      _setBucket(key, cur.filter((item) => item.id !== tempId))
      await dropInk(local.scope, local.scopeId, saved.id).catch(() => undefined)
      return
    }
    const cur = inkStore.get().buckets[key] ?? []
    _setBucket(key, cur.map((item) => (item.id === tempId ? saved : item)))
  } catch {
    inkFlights.delete(tempId)
    const cur = inkStore.get().buckets[key] ?? []
    _setBucket(key, cur.filter((item) => item.id !== tempId))
  }
}

function _restoreStroke(key: string, removed: InkStroke): void {
  const cur = inkStore.get().buckets[key] ?? []
  if (!cur.some((item) => item.id === removed.id)) {
    _setBucket(key, [...cur, removed])
  }
}

function _setBucket(key: string, strokes: readonly InkStroke[]): void {
  const buckets = inkStore.get().buckets
  inkStore.set({ buckets: { ...buckets, [key]: strokes } })
}
