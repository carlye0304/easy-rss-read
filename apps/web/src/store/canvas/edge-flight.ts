import type { MapEdge } from '@easy-rss/shared'
import * as api from '@/api/boards'
import * as store from '@/store/board-store'

interface EdgeFlight {
  label: string | null
  dropped: boolean
}

const TEMP_EDGE_PRE = 'tmp-edge-'
const ALIAS_LIMIT = 512

let edgeSeq = 0
const edgeRevs = new Map<string, number>()
const edgeAlias = new Map<string, string>()
const flights = new Map<string, EdgeFlight>()

export function bumpEdgeRev(id: string): number {
  const key = aliasEdgeId(id)
  const next = (edgeRevs.get(key) ?? 0) + 1
  edgeRevs.set(key, next)
  return next
}

export function isEdgeRev(id: string, rev: number): boolean {
  return edgeRevs.get(aliasEdgeId(id)) === rev
}

export function aliasEdgeId(id: string): string {
  return edgeAlias.get(id) ?? id
}

export function nextTempEdge(): string {
  edgeSeq += 1
  return `${TEMP_EDGE_PRE}${String(edgeSeq)}`
}

export function openEdgeFlight(tempId: string): void {
  flights.set(tempId, { label: null, dropped: false })
}

export function isEdgeDropped(tempId: string): boolean {
  return flights.get(tempId)?.dropped ?? false
}

export function patchTempEdge(id: string, label: string): boolean {
  const hit = flights.get(id)
  if (!hit) {
    return false
  }
  hit.label = label
  return true
}

export function dropTempEdge(id: string): boolean {
  const hit = flights.get(id)
  if (!hit) {
    return false
  }
  hit.dropped = true
  return true
}

// 关系边 POST 返回后处理：静默将临时边替换为真实 ID，并自动补发飞行途中的改名或删除请求
export async function settleTempEdge(tempId: string, saved: MapEdge): Promise<void> {
  const hit = flights.get(tempId)
  flights.delete(tempId)
  _rememberAlias(tempId, saved.id)
  if (hit?.dropped) {
    dropLocalEdge(tempId)
    await api.dropEdge(saved.boardId, saved.id).catch(() => undefined)
    return
  }
  const nextLbl = hit?.label
  _swapStoreEdge(tempId, { ...saved, label: nextLbl ?? saved.label })
  if (nextLbl !== null && nextLbl !== undefined && nextLbl !== saved.label) {
    await _flushEdgeLbl(saved, nextLbl)
  }
}

export function failTempEdge(tempId: string): void {
  flights.delete(tempId)
  dropLocalEdge(tempId)
}

export function insertLocalEdge(edge: MapEdge): void {
  const view = store.boardStore.get().view
  if (!view || view.board.id !== edge.boardId) {
    return
  }
  store.boardStore.set({
    view: { ...view, edges: [...view.edges, edge] },
  })
}

export function patchLocalEdge(edgeId: string, label: string): void {
  const view = store.boardStore.get().view
  if (!view) {
    return
  }
  const target = aliasEdgeId(edgeId)
  const edges = view.edges.map((edge) => (
    edge.id === target || edge.id === edgeId ? { ...edge, label } : edge
  ))
  store.boardStore.set({ view: { ...view, edges } })
}

export function dropLocalEdge(edgeId: string): MapEdge | null {
  const view = store.boardStore.get().view
  if (!view) {
    return null
  }
  const target = aliasEdgeId(edgeId)
  const hit = view.edges.find((edge) => edge.id === target || edge.id === edgeId) ?? null
  if (!hit) {
    return null
  }
  const edges = view.edges.filter((edge) => edge.id !== target && edge.id !== edgeId)
  store.boardStore.set({ view: { ...view, edges } })
  return hit
}

function _rememberAlias(tempId: string, realId: string): void {
  if (edgeAlias.size >= ALIAS_LIMIT) {
    edgeAlias.clear()
  }
  edgeAlias.set(tempId, realId)
}

async function _flushEdgeLbl(saved: MapEdge, label: string): Promise<void> {
  const rev = bumpEdgeRev(saved.id)
  try {
    await api.editEdge(saved.boardId, saved.id, label)
  } catch {
    if (isEdgeRev(saved.id, rev)) {
      patchLocalEdge(saved.id, saved.label)
    }
  }
}

function _swapStoreEdge(tempId: string, saved: MapEdge): void {
  const view = store.boardStore.get().view
  if (!view || view.board.id !== saved.boardId) {
    return
  }
  const seen = new Set<string>()
  const edges: MapEdge[] = []
  for (const item of view.edges) {
    const next = item.id === tempId ? saved : item
    if (!seen.has(next.id)) {
      seen.add(next.id)
      edges.push(next)
    }
  }
  store.boardStore.set({ view: { ...view, edges } })
}
