import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { NodeActions, NodeVisual } from '@/components/board/MindCard'
import type { EditValues } from '@/components/board/NodeParts'
import type { OutlineActions } from '@/components/board/OutlineList'
import { TAG_TONE } from '@/domain/board'
import * as ops from '@/store/board-ops'
import type { TopicPlace } from '@/store/board-ops'
import * as store from '@/store/board-store'
import { BoardScene, usePanelFree } from '@/views/board/free/panelFree'
import type { PanelFreeOut } from '@/views/board/free/panelFree'
import { makeBatchOps, makeCardActions, makeListActions, runAutoGroup, submitTopic } from '@/views/board/panelActions'
import type { BatchOps, CreatorState } from '@/views/board/panelActions'
import { useBoardDrag } from '@/views/board/useBoardDrag'
import type { DragOut } from '@/views/board/useBoardDrag'
import { useBoardKeys } from '@/views/board/useBoardKeys'
import { usePanelData } from '@/views/board/usePanelData'
import type { PanelData } from '@/views/board/usePanelData'

export type { BatchOps, CreatorState }

export interface PanelModel {
  readonly data: PanelData
  readonly drag: DragOut
  readonly scene: BoardScene
  readonly liveInkRef: RefObject<HTMLCanvasElement | null>
  readonly shapeActive: boolean
  readonly nudged: boolean
  readonly creator: CreatorState | null
  readonly visualOf: (nodeId: string) => NodeVisual
  readonly cardActions: NodeActions
  readonly outlineActions: OutlineActions
  readonly batchOps: BatchOps
  readonly onCanvasDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onSheetKey: (ev: ReactKeyboardEvent<HTMLElement>) => void
  readonly onAutoGroup: () => void
  readonly onNewRoot: () => void
  readonly onCrumb: (nodeId: string | null) => void
  readonly onToggleMulti: () => void
  readonly onClearSel: () => void
  readonly onDropRel: (edgeId: string) => void
  readonly onEditRel: (edgeId: string, label: string) => void
  readonly onCreateTopic: (vals: EditValues) => void
  readonly onCloseTopic: () => void
}

interface CardActCtx {
  readonly base: NodeActions
  readonly drag: DragOut
  readonly freeBox: PanelFreeOut
  readonly selSet: ReadonlySet<string>
}

export function useBoardPanel(): PanelModel {
  const scene = _useScene()
  const onLiveVp = useCallback((vp: PanelData['flip']['viewport'], live: boolean): void => { scene.setVp(vp, live) }, [scene])
  const data = usePanelData(onLiveVp)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creator, setCreator] = useState<CreatorState | null>(null)
  const [nudged, setNudged] = useState(false)
  const liveInkRef = useRef<HTMLCanvasElement | null>(null)
  const freeBox = _useFreeTools(data, scene)
  const drag = _usePanelDrag(data, freeBox.shapeActive, scene)
  const openCreator = _useCreator(data.nodes, setEditingId, setCreator)
  const closePopup = _useClosePopup(setCreator, setEditingId)
  const baseCard = makeCardActions(data, drag, setCreator, setEditingId)
  const cardActions = _useCardActs({ base: baseCard, drag, freeBox, selSet: data.selSet })
  const hasPopup = creator !== null || editingId !== null
  const onSheetKey = _usePanelKeys(data, drag, { hasPopup, openCreator, closePopup, onLayer: freeBox.onLayer })
  const visualOf = _useVisualFn(data, drag, editingId)
  const onCanvasDown = _useCanvasDown(freeBox, drag)
  const onCrumb = _useCrumb(data.flip.captureFlip)
  const freeActs = {
    onShape: freeBox.onSetShape,
    onBatchCorner: freeBox.onBatchCorner,
    onLayer: freeBox.onLayer,
  }
  return {
    data,
    drag,
    scene,
    liveInkRef,
    shapeActive: freeBox.shapeActive,
    nudged,
    creator,
    visualOf,
    cardActions,
    outlineActions: makeListActions(drag, cardActions),
    batchOps: makeBatchOps(data, openCreator, cardActions.onStartEdit, freeActs),
    onCanvasDown,
    onSheetKey,
    onAutoGroup: () => runAutoGroup(data.flip.captureFlip, setNudged),
    onNewRoot: () => openCreator(ops.TOPIC_PLACE.ROOT, data.snap.focusId),
    onCrumb,
    onToggleMulti: store.toggleMulti,
    onClearSel: store.clearSelect,
    onDropRel: _onDropRel,
    onEditRel: freeBox.onEditRel,
    onCreateTopic: (vals) => submitTopic(creator, vals, setCreator, data.flip.captureFlip),
    onCloseTopic: () => setCreator(null),
  }
}

function _onDropRel(edgeId: string): void {
  void ops.unlinkRelation(edgeId)
}

function _useFreeTools(data: PanelData, scene: BoardScene): PanelFreeOut {
  return usePanelFree({
    spots: data.layout.spots,
    nodes: data.nodes,
    selectedIds: data.snap.selectedIds,
    getVp: data.flip.getVp,
    canvasRef: data.canvasRef,
    worldRef: data.worldRef,
    scene,
  })
}

function _useScene(): BoardScene {
  const scene = useMemo(() => new BoardScene(), [])
  useEffect(() => () => { scene.dispose() }, [scene])
  return scene
}

function _useClosePopup(
  setCreator: (next: CreatorState | null) => void,
  setEditingId: (id: string | null) => void,
): () => void {
  return useCallback((): void => {
    setCreator(null)
    setEditingId(null)
  }, [setCreator, setEditingId])
}

function _useCrumb(captureFlip: () => void): (id: string | null) => void {
  return useCallback((id: string | null): void => {
    captureFlip()
    store.focusBranch(id)
  }, [captureFlip])
}

function _useCanvasDown(
  freeBox: PanelFreeOut,
  drag: DragOut,
): (ev: ReactPointerEvent<HTMLDivElement>) => void {
  return useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>): void => {
      if (drag.isSpaceHeld() || !freeBox.shapeActive) {
        drag.onCanvasDown(ev)
      } else {
        freeBox.onDrawDown(ev)
      }
    },
    [freeBox, drag],
  )
}

// 保持 cardActions 引用在整张画板生命周期内恒定，确保未变更卡片的 React.memo 100% 命中
function _useCardActs(ctx: CardActCtx): NodeActions {
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  return useMemo(
    (): NodeActions => ({
      onPick: (id, additive) => {
        const cur = ctxRef.current
        if (!cur.drag.isSpaceHeld() && !cur.freeBox.didJustDrag()) {
          cur.base.onPick(id, additive)
        }
      },
      onStartDrag: (id, ev) => {
        const cur = ctxRef.current
        if (cur.drag.isSpaceHeld() || (cur.freeBox.shapeActive && !cur.selSet.has(id))) {
          return
        }
        if (ev.shiftKey) {
          cur.drag.onCardDown(id, ev)
          return
        }
        cur.freeBox.startFreeDrag(id, ev)
      },
      onResizeDown: (id, dir, ev) => ctxRef.current.freeBox.onResizeDown(id, dir, ev),
      onResetSize: (id) => ctxRef.current.freeBox.onResetSize(id),
      onStartWire: (id, ev) => ctxRef.current.base.onStartWire(id, ev),
      onFold: (id) => ctxRef.current.base.onFold(id),
      onOpenSrc: (anchor) => ctxRef.current.base.onOpenSrc(anchor),
      onStartEdit: (id) => ctxRef.current.base.onStartEdit(id),
      onSaveEdit: (id, vals) => ctxRef.current.base.onSaveEdit(id, vals),
      onStopEdit: () => ctxRef.current.base.onStopEdit(),
      onHeight: (id, h) => ctxRef.current.base.onHeight(id, h),
    }),
    [],
  )
}

function _useCreator(
  nodes: PanelData['nodes'],
  setEditingId: (id: string | null) => void,
  setCreator: (next: CreatorState | null) => void,
): (place: TopicPlace, refId: string | null) => void {
  return useCallback(
    (place: TopicPlace, refId: string | null): void => {
      const refNode = refId ? nodes.find((n) => n.id === refId) : undefined
      setEditingId(null)
      setCreator({ place, refId, tagColor: refNode?.tagColor || TAG_TONE.YELLOW })
    },
    [nodes, setEditingId, setCreator],
  )
}

function _usePanelDrag(data: PanelData, shapeActive: boolean, scene: BoardScene): DragOut {
  return useBoardDrag({
    nodes: data.nodes,
    view: data.viewMode,
    multi: data.snap.multi,
    layout: data.layout,
    getVp: data.flip.getVp,
    liveVp: data.flip.liveVp,
    commitVp: data.flip.commitVp,
    scene,
    shapeActive,
    canvasRef: data.canvasRef,
    worldRef: data.worldRef,
    captureFlip: data.flip.captureFlip,
    onMove: (id, slot) => void ops.relocateNode(id, slot),
    onStep: (id, act) => void ops.stepTreeNode(id, act),
    onWire: (fromId, toId) => void ops.linkRelation(fromId, toId),
    onMarquee: store.selectBox,
    onClearSel: store.clearSelect,
  })
}

interface PanelKeyActs {
  readonly hasPopup: boolean
  readonly openCreator: (place: TopicPlace, refId: string | null) => void
  readonly closePopup: () => void
  readonly onLayer: PanelFreeOut['onLayer']
}

function _usePanelKeys(data: PanelData, drag: DragOut, acts: PanelKeyActs): (ev: ReactKeyboardEvent<HTMLElement>) => void {
  return useBoardKeys({
    sheetRef: data.sheetRef,
    worldRef: data.worldRef,
    nodes: data.nodes,
    selectedIds: data.snap.selectedIds,
    multi: data.snap.multi,
    focusId: data.snap.focusId,
    view: data.viewMode,
    dragging: drag.dragId !== null || drag.wire !== null || drag.marquee !== null,
    hasPopup: acts.hasPopup,
    captureFlip: data.flip.captureFlip,
    cancelDrag: drag.cancelDrag,
    closePopup: acts.closePopup,
    onClearSel: store.clearSelect,
    onFocusBranch: store.focusBranch,
    onGroup: () => void ops.groupSelected(),
    onMerge: () => void ops.mergeSelected(),
    onStep: (id, act) => void ops.stepTreeNode(id, act),
    onOpenCreator: acts.openCreator,
    onFold: (id) => void ops.toggleFold(id),
    onSelect: store.selectNode,
    onRemove: (id) => void ops.removeSelected(id),
    onLayer: acts.onLayer,
  })
}

function _useVisualFn(data: PanelData, drag: DragOut, editingId: string | null): (nodeId: string) => NodeVisual {
  const showTick = data.snap.multi || data.snap.selectedIds.length > 1
  return useCallback(
    (id: string): NodeVisual => {
      const chosen = data.selSet.has(id)
      return {
        mounted: data.snap.mountId === id,
        chosen,
        ticked: showTick && chosen,
        editing: editingId === id,
        dragging: drag.dragId === id,
        nestTarget: drag.nestId === id,
        pulsed: data.flip.pulsedId === id,
        shiftY: drag.shiftOf(id),
        focusTab: data.activeTabId === id,
      }
    },
    [data.snap.mountId, data.selSet, showTick, editingId, drag, data.flip.pulsedId, data.activeTabId],
  )
}
