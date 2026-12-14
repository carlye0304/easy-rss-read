import { useCallback, useEffect, useRef, useState } from 'react'
import { VIEW_MODE } from '@easy-rss/shared'
import type { BoardView as BoardData } from '@easy-rss/shared'
import {
  ZERO_POINT,
  fitBoardPan,
  nodeBoxes,
  nodeSpots,
  panToBox,
} from '@/domain/board'
import type { Point, Size } from '@/domain/board'
import { useApp } from '@/store/app-store'
import {
  addTopicNode,
  cardFromNode,
  deleteBoardNode,
  editBoardNode,
  makeNewBoard,
  organizeBoard,
  pickNode,
  switchBoard,
  syncBoardRoute,
} from '@/store/board-store'

export interface BoardStage {
  readonly pan: Point
  readonly viewSize: Size
  readonly editingId: string | null
  readonly setPan: (next: Point) => void
  readonly setViewSize: (next: Size) => void
  readonly setEditingId: (id: string | null) => void
  readonly runLayout: () => void
  readonly createAt: (spot: Point) => void
  readonly chooseBoard: (id: string) => void
  readonly createBoard: () => void
  readonly saveNode: (id: string, text: string) => void
}

interface KeyInput {
  readonly active: boolean
  readonly selectedId: string | null
  readonly editingId: string | null
  readonly onEdit: (nodeId: string) => void
  readonly onLayout: () => void
}

const DEFAULT_SIZE: Size = Object.freeze({ w: 720, h: 520 })
const EV_KEY = 'keydown'
const KEY_DEL = 'Delete'
const KEY_BACK = 'Backspace'
const KEY_ENTER = 'Enter'
const KEY_ESC = 'Escape'
const KEY_S = 's'
const KEY_L = 'l'

export function useBoardStage(docked: boolean, selectedId: string | null): BoardStage {
  const app = useApp()
  const [pan, setPan] = useState<Point>(ZERO_POINT)
  const [viewSize, setViewSize] = useState<Size>(DEFAULT_SIZE)
  const [editingId, setEditingId] = useState<string | null>(null)

  const inBoardMode = app.route.mode === VIEW_MODE.BOARD
  const routeBoardId = inBoardMode ? app.route.boardId : null
  const routeNodeId = inBoardMode ? app.route.nodeId : null
  const targetBoardId = routeBoardId ?? app.prefs.boardId

  useRouteSync(targetBoardId, routeNodeId, docked, viewSize, setPan)

  const runLayout = useCallback((): void => {
    void organizeBoard().then((next) => {
      if (next) {
        setPan(docked ? ZERO_POINT : _fitView(next))
      }
    })
  }, [docked])

  useBoardKeys({
    active: inBoardMode,
    selectedId,
    editingId,
    onEdit: setEditingId,
    onLayout: runLayout,
  })

  return {
    pan,
    viewSize,
    editingId,
    setPan,
    setViewSize,
    setEditingId,
    runLayout,
    createAt: (spot) => _createTopicAt(spot, setEditingId),
    chooseBoard: (id) => _chooseBoard(id, setEditingId, setPan),
    createBoard: () => _createBoard(setEditingId, setPan),
    saveNode: (id, text) => _saveNode(id, text, setEditingId),
  }
}

function useRouteSync(
  boardId: string | null,
  nodeId: string | null,
  docked: boolean,
  viewSize: Size,
  setPan: (next: Point) => void,
): void {
  const framedRef = useRef<string | null>(null)
  const sizeRef = useRef(viewSize)
  sizeRef.current = viewSize

  useEffect(() => {
    let cancelled = false
    void syncBoardRoute(boardId, nodeId).then((view) => {
      if (cancelled || !view) {
        return
      }
      const key = `${view.board.id}:${nodeId ?? ''}`
      if (framedRef.current === key) {
        return
      }
      framedRef.current = key
      setPan(_frameRoute(view, nodeId, docked, sizeRef.current))
    })
    return () => {
      cancelled = true
    }
  }, [boardId, nodeId, docked, setPan])
}

function useBoardKeys(input: KeyInput): void {
  useEffect(() => {
    if (!input.active || input.editingId) {
      return
    }
    const onKey = (ev: KeyboardEvent): void => {
      if (!_isEditable(ev.target)) {
        _dispatchKey(ev, input)
      }
    }
    window.addEventListener(EV_KEY, onKey)
    return () => window.removeEventListener(EV_KEY, onKey)
  }, [input])
}

function _createTopicAt(spot: Point, setEdit: (id: string | null) => void): void {
  void addTopicNode(spot).then((created) => {
    if (created) {
      setEdit(created.id)
    }
  })
}

function _chooseBoard(
  id: string,
  setEdit: (id: string | null) => void,
  setPan: (next: Point) => void,
): void {
  setEdit(null)
  void switchBoard(id).then((next) => setPan(_fitView(next)))
}

function _createBoard(
  setEdit: (id: string | null) => void,
  setPan: (next: Point) => void,
): void {
  setEdit(null)
  void makeNewBoard().then(() => setPan(ZERO_POINT))
}

function _saveNode(
  nodeId: string,
  text: string,
  setEdit: (id: string | null) => void,
): void {
  setEdit(null)
  void editBoardNode(nodeId, text)
}

function _dispatchKey(ev: KeyboardEvent, input: KeyInput): void {
  const lower = ev.key.toLowerCase()
  if (_isLayoutKey(ev, lower)) {
    ev.preventDefault()
    input.onLayout()
    return
  }
  if (_hasMod(ev)) {
    return
  }
  if (ev.key === KEY_ESC && input.selectedId) {
    ev.preventDefault()
    pickNode(null)
    return
  }
  if (input.selectedId) {
    _runNodeKey(ev, lower, input.selectedId, input.onEdit)
  }
}

function _isLayoutKey(ev: KeyboardEvent, lower: string): boolean {
  return (ev.metaKey || ev.ctrlKey) && !ev.altKey && lower === KEY_L
}

function _hasMod(ev: KeyboardEvent): boolean {
  return ev.metaKey || ev.ctrlKey || ev.altKey
}

function _runNodeKey(
  ev: KeyboardEvent,
  lower: string,
  nodeId: string,
  onEdit: (id: string) => void,
): void {
  if (ev.key === KEY_DEL || ev.key === KEY_BACK) {
    ev.preventDefault()
    void deleteBoardNode(nodeId)
    return
  }
  if (lower === KEY_S) {
    ev.preventDefault()
    void cardFromNode(nodeId)
    return
  }
  if (ev.key === KEY_ENTER) {
    ev.preventDefault()
    onEdit(nodeId)
  }
}

function _isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return true
  }
  return target.isContentEditable
}

function _fitView(view: BoardData): Point {
  const spots = nodeSpots(view.nodes, null, null)
  return fitBoardPan(view.nodes, spots)
}

function _frameRoute(
  view: BoardData,
  nodeId: string | null,
  docked: boolean,
  size: Size,
): Point {
  if (docked) {
    return ZERO_POINT
  }
  const spots = nodeSpots(view.nodes, null, null)
  if (nodeId) {
    const boxes = nodeBoxes(view.nodes, spots, {}, docked)
    const box = boxes.get(nodeId)
    if (box) {
      return panToBox(box, size)
    }
  }
  return fitBoardPan(view.nodes, spots)
}
