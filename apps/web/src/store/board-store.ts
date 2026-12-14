import { NODE_KIND } from '@easy-rss/shared'
import type { Board, BoardList, BoardView, EdgeIn, MapEdge, MapNode, NodeIn } from '@easy-rss/shared'
import {
  CURRENT_BOARD,
  addEdge,
  addNode,
  createBoard,
  dropEdge,
  dropNode,
  editBoard,
  editNode,
  fetchBoard,
  fetchBoards,
  layoutBoard,
  nodeToCard,
} from '@/api/boards'
import type { Point } from '@/domain/board'
import { appStore, setPrefs, showUndo } from '@/store/app-store'
import { createStore, useStore } from '@/store/core'
import { loadReview } from '@/store/review-store'

export interface BoardSnap {
  readonly boards: readonly Board[]
  readonly board: Board | null
  readonly view: BoardView | null
  readonly selectedId: string | null
}

export const boardStore = createStore<BoardSnap>({
  boards: [],
  board: null,
  view: null,
  selectedId: null,
})

export function useBoard(): BoardSnap {
  return useStore(boardStore)
}

export async function loadBoards(): Promise<void> {
  const list = await fetchBoards()
  const board = _resolveCurrent(list)
  boardStore.set({ boards: list.boards, board })
}

// 阅读页摘录后刷新当前画板（脑图坞打开时节点即刻落入，保留有效选中节点）
export async function reloadBoard(): Promise<void> {
  const list = await fetchBoards()
  const prev = boardStore.get()
  const board = _resolveCurrent(list)
  if (!board) {
    boardStore.set({ boards: list.boards, board: null, view: null, selectedId: null })
    return
  }
  const view = await fetchBoard(board.id)
  _applyView(view, _keepSelected(view.nodes, prev.selectedId), list.boards)
}

export function pickNode(selectedId: string | null): void {
  boardStore.set({ selectedId })
}

export async function syncBoardRoute(boardId: string | null, nodeId: string | null): Promise<BoardView | null> {
  if (boardStore.get().boards.length === 0) {
    await loadBoards()
  }
  const snap = boardStore.get()
  const targetId = boardId ?? snap.board?.id ?? CURRENT_BOARD
  if (snap.view?.board.id === targetId) {
    _selectIfFound(snap.view.nodes, nodeId)
    return snap.view
  }
  const view = await fetchBoard(targetId)
  const picked = _resolvePicked(view.nodes, nodeId, snap.selectedId)
  _applyView(view, picked)
  return view
}

export async function switchBoard(boardId: string): Promise<BoardView> {
  setPrefs({ boardId })
  const view = await fetchBoard(boardId)
  _applyView(view, null)
  return view
}

export async function makeNewBoard(): Promise<BoardView> {
  const created = await createBoard({})
  setPrefs({ boardId: created.id })
  const [list, view] = await Promise.all([fetchBoards(), fetchBoard(created.id)])
  _applyView(view, null, list.boards)
  return view
}

export async function renameBoard(name: string): Promise<void> {
  const snap = boardStore.get()
  if (!snap.board) {
    return
  }
  const saved = await editBoard(snap.board.id, { name })
  const view = snap.view ? { ...snap.view, board: saved } : null
  boardStore.set({
    boards: _patchBoards(snap.boards, saved),
    board: saved,
    view,
  })
}

export async function addTopicNode(spot: Point): Promise<MapNode | null> {
  const board = boardStore.get().board
  if (!board) {
    return null
  }
  const saved = await addNode(board.id, {
    kind: NODE_KIND.TOPIC,
    text: '',
    x: Math.round(spot.x),
    y: Math.round(spot.y),
  })
  const cur = boardStore.get()
  const edges = saved.edge ? [...(cur.view?.edges ?? []), saved.edge] : (cur.view?.edges ?? [])
  const view: BoardView = {
    board: saved.board,
    nodes: [...(cur.view?.nodes ?? []), saved.node],
    edges,
  }
  _applyView(view, saved.node.id)
  return saved.node
}

export async function moveBoardNode(nodeId: string, spot: Point): Promise<void> {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  const x = Math.round(spot.x)
  const y = Math.round(spot.y)
  _patchLocalNode(nodeId, { x, y, inbox: false })
  const saved = await editNode(view.board.id, nodeId, { x, y, inbox: false })
  _replaceNode(saved)
}

export async function editBoardNode(nodeId: string, text: string): Promise<void> {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  _patchLocalNode(nodeId, { text })
  const saved = await editNode(view.board.id, nodeId, { text })
  _replaceNode(saved)
}

export async function linkBoardNodes(from: string, to: string): Promise<void> {
  const view = boardStore.get().view
  if (!view || from === to) {
    return
  }
  const edge = await addEdge(view.board.id, { from, to })
  const next = await fetchBoard(view.board.id)
  _applyView(next, boardStore.get().selectedId)
  showUndo(() => {
    void unlinkBoardEdge(edge.id)
  })
}

export async function unlinkBoardEdge(edgeId: string): Promise<void> {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  const next = await dropEdge(view.board.id, edgeId)
  _applyView(next, boardStore.get().selectedId)
}

export async function cardFromNode(nodeId: string): Promise<void> {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  const res = await nodeToCard(view.board.id, nodeId)
  _replaceNode(res.node)
  await loadReview()
}

export async function deleteBoardNode(nodeId: string): Promise<void> {
  const snap = boardStore.get()
  const view = snap.view
  if (!view) {
    return
  }
  const target = view.nodes.find((item) => item.id === nodeId)
  if (!target) {
    return
  }
  const edges = view.edges.filter((edge) => edge.from === nodeId || edge.to === nodeId)
  const next = await dropNode(view.board.id, nodeId)
  const keep = snap.selectedId === nodeId ? null : snap.selectedId
  _applyView(next, keep)
  showUndo(() => {
    void _restoreDeleted(view.board.id, target, edges)
  })
}

export async function organizeBoard(): Promise<BoardView | null> {
  const view = boardStore.get().view
  if (!view) {
    return null
  }
  const next = await layoutBoard(view.board.id)
  _applyView(next, boardStore.get().selectedId)
  return next
}

function _resolveCurrent(list: BoardList): Board | null {
  const prefId = appStore.get().prefs.boardId
  const byPref = prefId ? list.boards.find((item) => item.id === prefId) : undefined
  return byPref
    ?? list.boards.find((item) => item.id === list.currentId)
    ?? list.boards[0]
    ?? null
}

function _applyView(view: BoardView, selectedId: string | null, baseBoards?: readonly Board[]): void {
  const list = baseBoards ?? boardStore.get().boards
  boardStore.set({ boards: _patchBoards(list, view.board), board: view.board, view, selectedId })
}

function _selectIfFound(nodes: readonly MapNode[], nodeId: string | null): void {
  if (nodeId && _hasNode(nodes, nodeId) && boardStore.get().selectedId !== nodeId) {
    boardStore.set({ selectedId: nodeId })
  }
}

function _resolvePicked(nodes: readonly MapNode[], nodeId: string | null, fallbackId: string | null): string | null {
  if (nodeId && _hasNode(nodes, nodeId)) {
    return nodeId
  }
  return _keepSelected(nodes, fallbackId)
}

function _hasNode(nodes: readonly MapNode[], nodeId: string): boolean {
  return nodes.some((node) => node.id === nodeId)
}

function _keepSelected(nodes: readonly MapNode[], selectedId: string | null): string | null {
  return selectedId && _hasNode(nodes, selectedId) ? selectedId : null
}

function _patchBoards(boards: readonly Board[], saved: Board): readonly Board[] {
  if (!boards.some((item) => item.id === saved.id)) {
    return [saved, ...boards]
  }
  return boards.map((item) => (item.id === saved.id ? saved : item))
}

function _patchLocalNode(nodeId: string, patch: Partial<MapNode>): void {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  const nodes = view.nodes.map((node) => (node.id === nodeId ? { ...node, ...patch } : node))
  boardStore.set({ view: { ...view, nodes } })
}

function _replaceNode(saved: MapNode): void {
  const view = boardStore.get().view
  if (!view) {
    return
  }
  const nodes = view.nodes.map((node) => (node.id === saved.id ? saved : node))
  boardStore.set({ view: { ...view, nodes } })
}

async function _restoreDeleted(boardId: string, node: MapNode, edges: readonly MapEdge[]): Promise<void> {
  const input: NodeIn = {
    kind: node.kind,
    text: node.text,
    summary: node.summary,
    ...(node.anchor ? { anchor: node.anchor } : {}),
    ...(node.inbox ? {} : { x: node.x, y: node.y }),
  }
  const saved = await addNode(boardId, input)
  const restored = edges.map((edge): EdgeIn => ({
    from: edge.from === node.id ? saved.node.id : edge.from,
    to: edge.to === node.id ? saved.node.id : edge.to,
    kind: edge.kind,
  }))
  await Promise.all(restored.map((item) => addEdge(boardId, item).catch(() => null)))
  const [list, view] = await Promise.all([fetchBoards(), fetchBoard(boardId)])
  _applyView(view, saved.node.id, list.boards)
}
