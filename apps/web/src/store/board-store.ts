import type { Board, BoardList, BoardView, MapNode } from '@easy-rss/shared'
import { CURRENT_BOARD, createBoard, editNode, fetchBoard, fetchBoards, nodeToCard } from '@/api/boards'
import { dedupeOrder, hasCycle, openPathIds } from '@/domain/tree/forest'
import { appStore, setPrefs } from '@/store/app-store'
import { createStore, useStore } from '@/store/core'
import { loadReview } from '@/store/review-store'

export interface BoardSnap {
  readonly boards: readonly Board[]
  readonly board: Board | null
  readonly view: BoardView | null
  readonly selectedId: string | null
  readonly selectedIds: readonly string[]
  readonly multi: boolean
  readonly focusId: string | null
  readonly mountId: string | null
  readonly pulseId: string | null
  readonly pulseSeq: number
}

const FAN_MAX = 3
const RESET_SEL = Object.freeze({
  selectedId: null,
  selectedIds: [] as readonly string[],
  multi: false,
  focusId: null,
  mountId: null,
  pulseId: null,
})

export const boardStore = createStore<BoardSnap>({
  boards: [],
  board: null,
  view: null,
  ...RESET_SEL,
  pulseSeq: 0,
})

export function useBoard(): BoardSnap {
  return useStore(boardStore)
}

export async function loadBoards(): Promise<void> {
  const list = await fetchBoards()
  boardStore.set({ boards: list.boards, board: _resolveCurrent(list) })
}

export async function reloadBoard(): Promise<void> {
  const list = await fetchBoards()
  const prev = boardStore.get()
  const board = _resolveCurrent(list)
  if (!board) {
    boardStore.set({ boards: list.boards, board: null, view: null, ...RESET_SEL })
    return
  }
  const view = await fetchBoard(board.id)
  _commitLoaded(view, prev, list.boards)
}

export async function openBoard(boardId: string | null): Promise<BoardView> {
  const snap = boardStore.get()
  const targetId = boardId ?? snap.board?.id ?? CURRENT_BOARD
  if (snap.view?.board.id === targetId) {
    return snap.view
  }
  return switchBoard(targetId)
}

export async function switchBoard(boardId: string): Promise<BoardView> {
  const view = await fetchBoard(boardId)
  setPrefs({ boardId: view.board.id })
  const saved = _withPreview(view)
  boardStore.set({
    boards: _patchBoards(boardStore.get().boards, saved),
    board: saved,
    view,
    ...RESET_SEL,
  })
  return view
}

export function applyView(view: BoardView): void {
  const snap = boardStore.get()
  const boards = _patchBoards(snap.boards, _withPreview(view))
  if (snap.view?.board.id !== view.board.id) {
    boardStore.set({ boards })
    return
  }
  const opened = _unfoldMount(snap, view)
  _commitLoaded(opened, snap, boards)
}

export function commitView(view: BoardView, pickId?: string | null): void {
  const snap = boardStore.get()
  const saved = _withPreview(view)
  const boards = _patchBoards(snap.boards, saved)
  if (pickId === undefined) {
    _commitLoaded(view, snap, boards)
    return
  }
  const valid = new Set(view.nodes.map((item) => item.id))
  const cleanPick = pickId && valid.has(pickId) ? pickId : null
  const prevMount = snap.mountId && valid.has(snap.mountId) ? snap.mountId : null
  boardStore.set({
    boards,
    board: saved,
    view,
    focusId: snap.focusId && valid.has(snap.focusId) ? snap.focusId : null,
    multi: false,
    selectedId: cleanPick,
    selectedIds: cleanPick ? [cleanPick] : [],
    mountId: cleanPick ?? prevMount,
  })
}

export function revealNode(nodeId: string): void {
  const snap = boardStore.get()
  const view = snap.view
  const pulse = {
    selectedId: nodeId,
    selectedIds: [nodeId],
    multi: false,
    mountId: nodeId,
    pulseId: nodeId,
    pulseSeq: snap.pulseSeq + 1,
  }
  if (!view || !view.nodes.some((node) => node.id === nodeId)) {
    boardStore.set(pulse)
    return
  }
  const toOpen = openPathIds(view.nodes, nodeId)
  const nextView = toOpen.length > 0 ? _unfoldLocal(view, toOpen) : view
  const keepFocus = !snap.focusId || hasCycle(nextView.nodes, snap.focusId, nodeId)
  boardStore.set({ ...pulse, view: nextView, focusId: keepFocus ? snap.focusId : null })
  for (const ancId of toOpen) {
    editNode(view.board.id, ancId, { collapsed: false }).catch(() => undefined)
  }
}

export function selectNode(nodeId: string, additive: boolean): void {
  const snap = boardStore.get()
  if (!additive && !snap.multi) {
    if (_isOnlySel(snap, nodeId)) {
      return
    }
    boardStore.set({ selectedId: nodeId, selectedIds: [nodeId], mountId: nodeId })
    return
  }
  const nextIds = snap.selectedIds.includes(nodeId)
    ? snap.selectedIds.filter((id) => id !== nodeId)
    : dedupeOrder([...snap.selectedIds, nodeId])
  boardStore.set({ selectedIds: nextIds, selectedId: nextIds[0] ?? snap.mountId })
}

export function selectBox(nodeIds: readonly string[], additive = false): void {
  const snap = boardStore.get()
  const nextIds = dedupeOrder(additive ? [...snap.selectedIds, ...nodeIds] : nodeIds)
  if (_sameIds(snap.selectedIds, nextIds)) {
    return
  }
  boardStore.set({ selectedIds: nextIds, selectedId: nextIds[0] ?? snap.mountId })
}

export function clearSelect(): void {
  const snap = boardStore.get()
  if (snap.selectedIds.length === 0 && snap.selectedId === snap.mountId && !snap.multi) {
    return
  }
  boardStore.set({ selectedIds: [], selectedId: snap.mountId, multi: false })
}

export function toggleMulti(): void {
  const snap = boardStore.get()
  const next = !snap.multi
  boardStore.set({ multi: next, selectedIds: next ? snap.selectedIds : [], selectedId: next ? snap.selectedId : snap.mountId })
}

export function focusBranch(nodeId: string | null): void {
  const view = boardStore.get().view
  const target = _findNode(view, nodeId)
  const targetId = target ? target.id : null
  const shouldOpen = Boolean(target?.collapsed && view)
  const nextView = shouldOpen && view && targetId ? _unfoldLocal(view, [targetId]) : view
  boardStore.set({
    view: nextView,
    focusId: targetId,
    mountId: targetId,
    selectedId: targetId,
    selectedIds: [],
    multi: false,
  })
  if (shouldOpen && view && targetId) {
    editNode(view.board.id, targetId, { collapsed: false }).catch(() => undefined)
  }
}

export async function makeNewBoard(): Promise<BoardView> {
  const created = await createBoard({})
  const [list, view] = await Promise.all([fetchBoards(), switchBoard(created.id)])
  boardStore.set({ boards: _patchBoards(list.boards, view.board) })
  return view
}

export async function cardFromNode(nodeId: string): Promise<void> {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  const res = await nodeToCard(view.board.id, nodeId)
  replaceLocal(res.node)
  await loadReview()
}

export function patchLocalNode(nodeId: string, patch: Partial<MapNode>): void {
  const view = boardStore.get().view
  if (view) {
    const nodes = view.nodes.map((item) => (item.id === nodeId ? { ...item, ...patch } : item))
    boardStore.set({ view: { ...view, nodes } })
  }
}

export function replaceLocal(saved: MapNode): void {
  const view = boardStore.get().view
  if (view) {
    const nodes = view.nodes.map((item) => (item.id === saved.id ? saved : item))
    boardStore.set({ view: { ...view, nodes } })
  }
}

function _unfoldMount(snap: BoardSnap, next: BoardView): BoardView {
  const mountId = snap.mountId
  const prev = snap.view
  if (!mountId || !prev || next.nodes.length <= prev.nodes.length) {
    return next
  }
  const mount = next.nodes.find((item) => item.id === mountId)
  if (!mount?.collapsed) {
    return next
  }
  const oldIds = new Set(prev.nodes.map((item) => item.id))
  const addedUnderMount = next.nodes.some((item) => !oldIds.has(item.id) && item.parentId === mountId)
  if (!addedUnderMount) {
    return next
  }
  editNode(next.board.id, mountId, { collapsed: false }).catch(() => undefined)
  return _unfoldLocal(next, [mountId])
}

function _findNode(view: BoardView | null, nodeId: string | null): MapNode | undefined {
  return view && nodeId ? view.nodes.find((item) => item.id === nodeId) : undefined
}

function _resolveCurrent(list: BoardList): Board | null {
  const prefId = appStore.get().prefs.boardId
  const byPref = prefId ? list.boards.find((item) => item.id === prefId) : undefined
  return byPref ?? list.boards.find((item) => item.id === list.currentId) ?? list.boards[0] ?? null
}

function _commitLoaded(view: BoardView, prev: BoardSnap, boards: readonly Board[]): void {
  const valid = new Set(view.nodes.map((item) => item.id))
  const selectedIds = dedupeOrder(prev.selectedIds, valid)
  const mountId = prev.mountId && valid.has(prev.mountId) ? prev.mountId : null
  const focusId = prev.focusId && valid.has(prev.focusId) ? prev.focusId : null
  const fallbackSel = prev.selectedId && valid.has(prev.selectedId) ? prev.selectedId : mountId
  const saved = _withPreview(view)
  boardStore.set({
    boards: _patchBoards(boards, saved),
    board: saved,
    view,
    selectedIds,
    selectedId: selectedIds[0] ?? fallbackSel,
    focusId,
    mountId,
  })
}

function _withPreview(view: BoardView): Board {
  const previewArts = view.articles.slice(0, FAN_MAX).map(({ id, title, color }) => ({ id, title, color }))
  return { ...view.board, previewArts }
}

function _unfoldLocal(view: BoardView, openIds: readonly string[]): BoardView {
  const set = new Set(openIds)
  const nodes = view.nodes.map((item) => (set.has(item.id) ? { ...item, collapsed: false } : item))
  return { ...view, nodes }
}

function _patchBoards(boards: readonly Board[], saved: Board): readonly Board[] {
  return boards.some((item) => item.id === saved.id)
    ? boards.map((item) => (item.id === saved.id ? saved : item))
    : [saved, ...boards]
}

function _isOnlySel(snap: BoardSnap, id: string): boolean {
  return snap.selectedId === id && snap.mountId === id && snap.selectedIds.length === 1 && snap.selectedIds[0] === id
}

function _sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, idx) => id === b[idx])
}
