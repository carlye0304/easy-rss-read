import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { CanvasStyle, MapEdge, MapNode } from '@easy-rss/shared'
import { boardLabel, cardView } from '@/domain/board'
import { ROOM } from '@/domain/route'
import type { SheetView } from '@/domain/route'
import { buildCrumbs, flattenTree } from '@/domain/tree/forest'
import type { CrumbItem, FlatRow } from '@/domain/tree/forest'
import { layoutForest } from '@/domain/tree/layout'
import type { MapLayout } from '@/domain/tree/layout'
import { buildRelEdges, expandBounds } from '@/domain/tree/viewport'
import type { RelLine, Viewport } from '@/domain/tree/viewport'
import { fixStudioBoard, flipMapSide, setSheetView, useApp } from '@/store/app-store'
import { openBoard, revealNode, useBoard } from '@/store/board-store'
import type { BoardSnap } from '@/store/board-store'
import { useTreeFlip } from '@/views/board/useTreeFlip'
import type { FlipOut } from '@/views/board/useTreeFlip'

export interface PanelData {
  readonly snap: BoardSnap
  readonly viewMode: SheetView
  readonly canvasStyle: CanvasStyle
  readonly theme: string
  readonly title: string
  readonly nodes: readonly MapNode[]
  readonly rows: readonly FlatRow[]
  readonly layout: MapLayout
  readonly relEdges: readonly RelLine[]
  readonly crumbs: readonly CrumbItem[]
  readonly selSet: ReadonlySet<string>
  readonly singleNode: MapNode | null
  readonly activeTabId: string | null
  readonly flip: FlipOut
  readonly sheetRef: RefObject<HTMLDivElement | null>
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly onHeight: (nodeId: string, height: number) => void
  readonly changeView: (next: SheetView) => void
  readonly onFlipSide: () => void
}

interface TreeMemo {
  readonly rows: readonly FlatRow[]
  readonly layout: MapLayout
  readonly relEdges: readonly RelLine[]
  readonly crumbs: readonly CrumbItem[]
  readonly treeSig: string
}

interface SelMemo {
  readonly selSet: ReadonlySet<string>
  readonly singleNode: MapNode | null
  readonly activeTabId: string | null
}

const EMPTY_NODES: readonly MapNode[] = Object.freeze([])
const EMPTY_EDGES: readonly MapEdge[] = Object.freeze([])
const SIG_SEP = '|'
const FIELD_SEP = ':'

export function usePanelData(onLiveVp?: (vp: Viewport, live: boolean) => void): PanelData {
  const app = useApp()
  const snap = useBoard()
  const sheetRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<HTMLDivElement | null>(null)
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({})

  const nodes = snap.view?.nodes ?? EMPTY_NODES
  const edges = snap.view?.edges ?? EMPTY_EDGES
  const viewMode = app.route.view
  const title = snap.board ? boardLabel(snap.board, snap.boards) : ''

  _useRouteBoard(app.route.room, app.route.boardId, app.route.nodeId)
  const onHeight = useCallback((nodeId: string, h: number): void => {
    setHeights((prev) => (prev[nodeId] === h ? prev : { ...prev, [nodeId]: h }))
  }, [])

  const memo = _useTreeMemo(nodes, edges, snap.focusId, title, heights)
  const sel = _useSelMemo(nodes, snap, memo.rows)
  const flip = _usePanelFlip({
    snap,
    viewMode,
    memo,
    canvasRef,
    worldRef,
    onLiveVp,
  })
  const changeView = _useViewSwitch(viewMode, flip.captureFlip)

  return {
    snap,
    viewMode,
    canvasStyle: app.prefs.canvasStyle,
    theme: app.prefs.theme,
    title,
    nodes,
    ...memo,
    ...sel,
    flip,
    sheetRef,
    canvasRef,
    worldRef,
    onHeight,
    changeView,
    onFlipSide: flipMapSide,
  }
}

interface FlipArgs {
  readonly snap: BoardSnap
  readonly viewMode: SheetView
  readonly memo: TreeMemo
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly onLiveVp?: (vp: Viewport, live: boolean) => void
}

function _usePanelFlip(args: FlipArgs): FlipOut {
  return useTreeFlip({
    boardId: args.snap.board?.id ?? null,
    view: args.viewMode,
    focusId: args.snap.focusId,
    pulseId: args.snap.pulseId,
    pulseSeq: args.snap.pulseSeq,
    layout: args.memo.layout,
    treeSig: args.memo.treeSig,
    canvasRef: args.canvasRef,
    worldRef: args.worldRef,
    onLiveVp: args.onLiveVp,
  })
}

function _useViewSwitch(
  viewMode: SheetView,
  captureFlip: () => void,
): (next: SheetView) => void {
  return useCallback(
    (next: SheetView): void => {
      if (next !== viewMode) {
        captureFlip()
        setSheetView(next)
      }
    },
    [viewMode, captureFlip],
  )
}

function _useSelMemo(
  nodes: readonly MapNode[],
  snap: BoardSnap,
  rows: readonly FlatRow[],
): SelMemo {
  const selSet = useMemo(() => new Set(snap.selectedIds), [snap.selectedIds])
  const singleNode = useMemo(
    () => _resolveSingle(nodes, snap.selectedIds),
    [nodes, snap.selectedIds],
  )
  const activeTabId = snap.selectedIds[0] ?? snap.mountId ?? rows[0]?.node.id ?? null
  return { selSet, singleNode, activeTabId }
}

function _useTreeMemo(
  nodes: readonly MapNode[],
  edges: readonly MapEdge[],
  focusId: string | null,
  title: string,
  heights: Readonly<Record<string, number>>,
): TreeMemo {
  const rows = useMemo(() => flattenTree(nodes, focusId), [nodes, focusId])
  const baseLayout = useMemo(() => layoutForest(nodes, focusId, heights), [nodes, focusId, heights])
  const relEdges = useMemo(() => buildRelEdges(edges, baseLayout.spots), [edges, baseLayout.spots])
  const layout = useMemo(
    (): MapLayout => (relEdges.length === 0 ? baseLayout : { ...baseLayout, bounds: expandBounds(baseLayout.bounds, relEdges) }),
    [baseLayout, relEdges],
  )
  const rootCrumb = useMemo((): readonly CrumbItem[] => [{ id: null, label: title }], [title])
  const crumbs = useMemo(
    (): readonly CrumbItem[] => (focusId ? buildCrumbs(title, nodes, focusId, (item) => cardView(item).title) : rootCrumb),
    [title, nodes, focusId, rootCrumb],
  )
  const treeSig = useMemo(() => _buildSig(rows), [rows])
  return {
    rows,
    layout,
    relEdges,
    crumbs,
    treeSig,
  }
}

function _useRouteBoard(room: string, boardId: string | null, nodeId: string | null): void {
  useEffect(() => {
    void openBoard(boardId)
      .then((loaded) => {
        if (room === ROOM.STUDIO) {
          fixStudioBoard(loaded.board.id)
        }
        if (nodeId) {
          revealNode(nodeId)
        }
      })
      .catch(() => undefined)
  }, [room, boardId, nodeId])
}

function _buildSig(rows: readonly FlatRow[]): string {
  return rows
    .map((r) => [r.node.id, r.node.parentId ?? '', String(r.node.collapsed), String(r.node.isFrame)].join(FIELD_SEP))
    .join(SIG_SEP)
}

function _resolveSingle(nodes: readonly MapNode[], selectedIds: readonly string[]): MapNode | null {
  if (selectedIds.length !== 1) {
    return null
  }
  return nodes.find((item) => item.id === selectedIds[0]) ?? null
}
