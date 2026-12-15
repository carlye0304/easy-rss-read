import { useCallback, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { NodeActions, NodeVisual } from '@/components/board/MindCard'
import type { EditValues } from '@/components/board/NodeParts'
import type { OutlineActions } from '@/components/board/OutlineList'
import { TAG_TONE } from '@/domain/board'
import * as ops from '@/store/board-ops'
import type { TopicPlace } from '@/store/board-ops'
import * as store from '@/store/board-store'
import {
  makeBatchOps,
  makeCardActions,
  makeListActions,
  runAutoGroup,
  submitTopic,
} from '@/views/board/panelActions'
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
  readonly nudged: boolean
  readonly creator: CreatorState | null
  readonly visualOf: (nodeId: string) => NodeVisual
  readonly cardActions: NodeActions
  readonly outlineActions: OutlineActions
  readonly batchOps: BatchOps
  readonly onSheetKey: (ev: ReactKeyboardEvent<HTMLElement>) => void
  readonly onAutoGroup: () => void
  readonly onNewRoot: () => void
  readonly onCrumb: (nodeId: string | null) => void
  readonly onToggleMulti: () => void
  readonly onClearSel: () => void
  readonly onDropRel: (edgeId: string) => void
  readonly onCreateTopic: (vals: EditValues) => void
  readonly onCloseTopic: () => void
}

export function useBoardPanel(): PanelModel {
  const data = usePanelData()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creator, setCreator] = useState<CreatorState | null>(null)
  const [nudged, setNudged] = useState(false)

  const drag = _usePanelDrag(data)
  const openCreator = useCallback(
    (place: TopicPlace, refId: string | null): void => {
      const refNode = refId ? data.nodes.find((n) => n.id === refId) : undefined
      setEditingId(null)
      setCreator({ place, refId, tagColor: refNode?.tagColor || TAG_TONE.YELLOW })
    },
    [data.nodes],
  )
  const closePopup = useCallback((): void => {
    setCreator(null)
    setEditingId(null)
  }, [])

  const onSheetKey = _usePanelKeys(data, drag, creator !== null || editingId !== null, openCreator, closePopup)
  const visualOf = _useVisualFn(data, drag, editingId)
  const cardActions = makeCardActions(data, drag, setCreator, setEditingId)
  const outlineActions = makeListActions(data, drag, cardActions, openCreator)
  const batchOps = makeBatchOps(data, openCreator, cardActions.onStartEdit)

  return {
    data,
    drag,
    nudged,
    creator,
    visualOf,
    cardActions,
    outlineActions,
    batchOps,
    onSheetKey,
    onAutoGroup: () => runAutoGroup(data.flip.captureFlip, setNudged),
    onNewRoot: () => openCreator(ops.TOPIC_PLACE.ROOT, data.snap.focusId),
    onCrumb: (id) => {
      data.flip.captureFlip()
      store.focusBranch(id)
    },
    onToggleMulti: store.toggleMulti,
    onClearSel: store.clearSelect,
    onDropRel: (edgeId) => void ops.unlinkRelation(edgeId),
    onCreateTopic: (vals) => submitTopic(creator, vals, setCreator, data.flip.captureFlip),
    onCloseTopic: () => setCreator(null),
  }
}

function _usePanelDrag(data: PanelData): DragOut {
  return useBoardDrag({
    nodes: data.nodes,
    view: data.viewMode,
    multi: data.snap.multi,
    layout: data.layout,
    viewport: data.flip.viewport,
    setViewport: data.flip.setViewport,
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

function _usePanelKeys(
  data: PanelData,
  drag: DragOut,
  hasPopup: boolean,
  openCreator: (place: TopicPlace, refId: string | null) => void,
  closePopup: () => void,
): (ev: ReactKeyboardEvent<HTMLElement>) => void {
  return useBoardKeys({
    sheetRef: data.sheetRef,
    worldRef: data.worldRef,
    nodes: data.nodes,
    selectedIds: data.snap.selectedIds,
    multi: data.snap.multi,
    focusId: data.snap.focusId,
    dragging: drag.dragId !== null || drag.wire !== null || drag.marquee !== null,
    hasPopup,
    captureFlip: data.flip.captureFlip,
    cancelDrag: drag.cancelDrag,
    closePopup,
    onClearSel: store.clearSelect,
    onFocusBranch: store.focusBranch,
    onGroup: () => void ops.groupSelected(),
    onMerge: () => void ops.mergeSelected(),
    onStep: (id, act) => void ops.stepTreeNode(id, act),
    onOpenCreator: openCreator,
    onFold: (id) => void ops.toggleFold(id),
    onSelect: store.selectNode,
    onRemove: (id) => void ops.removeSelected(id),
  })
}

function _useVisualFn(
  data: PanelData,
  drag: DragOut,
  editingId: string | null,
): (nodeId: string) => NodeVisual {
  return useCallback(
    (id: string): NodeVisual => ({
      mounted: data.snap.mountId === id,
      chosen: data.selSet.has(id),
      editing: editingId === id,
      dragging: drag.dragId === id,
      nestTarget: drag.nestId === id,
      pulsed: data.flip.pulsedId === id,
      shiftY: drag.shiftOf(id),
      focusTab: data.activeTabId === id,
    }),
    [data.snap.mountId, data.selSet, editingId, drag, data.flip.pulsedId, data.activeTabId],
  )
}
