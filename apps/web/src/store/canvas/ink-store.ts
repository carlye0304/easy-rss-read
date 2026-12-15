import { INK_TOOL } from '@easy-rss/shared'
import type { InkScope, InkStroke, NodeShape, StrokePt } from '@easy-rss/shared'
import { dropInk, fetchInk, postInk } from '@/api/boards'
import { DRAW_MODE, INK_COLORS } from '@/domain/ink'
import type { DrawMode } from '@/domain/ink'
import { createStore, useStore } from '@/store/core'

export { DRAW_MODE, INK_COLORS }
export type { DrawMode }

export interface InkSnap {
  readonly mode: DrawMode
  readonly shape: NodeShape | null
  readonly locked: boolean
  readonly color: string
  readonly buckets: Readonly<Record<string, readonly InkStroke[]>>
}

const PEN_W = 2.8
const MARKER_W = 14
const KEY_SEP = ':'

export const inkStore = createStore<InkSnap>({
  mode: DRAW_MODE.SELECT,
  shape: null,
  locked: false,
  color: INK_COLORS[2] ?? '#E05A3F',
  buckets: {},
})

export function useInk(): InkSnap {
  return useStore(inkStore)
}

export function setDrawMode(mode: DrawMode): void {
  inkStore.set({ mode, shape: null })
}

export function setShapeTool(shape: NodeShape | null): void {
  inkStore.set({ shape, mode: DRAW_MODE.SELECT })
}

export function toggleLock(): void {
  inkStore.set({ locked: !inkStore.get().locked })
}

export function setInkColor(color: string): void {
  inkStore.set({ color })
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
  const width = tool === INK_TOOL.MARKER ? MARKER_W : PEN_W
  const tempId = `tmp-${String(Date.now())}`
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
  const prev = snap.buckets[key] ?? []
  _setBucket(key, [...prev, local])
  try {
    const saved = await postInk(scope, scopeId, { tool, color: snap.color, width, points: [...points] })
    const cur = inkStore.get().buckets[key] ?? []
    _setBucket(key, cur.map((item) => (item.id === tempId ? saved : item)))
  } catch {
    const cur = inkStore.get().buckets[key] ?? []
    _setBucket(key, cur.filter((item) => item.id !== tempId))
  }
}

export async function eraseInkStroke(scope: InkScope, scopeId: string, strokeId: string): Promise<void> {
  const key = inkKey(scope, scopeId)
  const cur = inkStore.get().buckets[key] ?? []
  _setBucket(key, cur.filter((item) => item.id !== strokeId))
  try {
    const res = await dropInk(scope, scopeId, strokeId)
    _setBucket(key, res.strokes)
  } catch {
    // 失败时静默保持当前页面状态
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
  const drop = new Set(ids)
  const key = inkKey(scope, scopeId)
  const cur = inkStore.get().buckets[key] ?? []
  _setBucket(key, cur.filter((item) => !drop.has(item.id)))
  await Promise.allSettled(ids.map((id) => dropInk(scope, scopeId, id)))
}

export async function undoLastInk(scope: InkScope, scopeId: string): Promise<void> {
  const key = inkKey(scope, scopeId)
  const list = inkStore.get().buckets[key] ?? []
  const last = list[list.length - 1]
  if (last) {
    await eraseInkStroke(scope, scopeId, last.id)
  }
}

function _setBucket(key: string, strokes: readonly InkStroke[]): void {
  const buckets = inkStore.get().buckets
  inkStore.set({ buckets: { ...buckets, [key]: strokes } })
}
