import type { Anchor } from '@easy-rss/shared'
import type { BatchBarProps } from '@/components/board/BatchBar'
import type { EditValues, NodeActions } from '@/components/board/MindCard'
import type { OutlineActions } from '@/components/board/OutlineList'
import { tagVar } from '@/domain/board'
import { openSource } from '@/store/app-store'
import * as ops from '@/store/board-ops'
import type { TopicPlace } from '@/store/board-ops'
import * as store from '@/store/board-store'
import { bumpCardBadge } from '@/store/reader-store'
import { flyBetween } from '@/util/fly'
import type { DragOut } from '@/views/board/useBoardDrag'
import type { PanelData } from '@/views/board/usePanelData'

export interface CreatorState {
  readonly place: TopicPlace
  readonly refId: string | null
  readonly tagColor: string
}

export type BatchOps = Omit<BatchBarProps, 'count' | 'multi' | 'singleNode'>

const NUDGE_MS = 640
const REVIEW_FLY_SEL = '[data-fly="review"]'
const ROOMS_SEL = '.rooms'
const BATCH_SEL = '.board-batch'
const DEFAULT_ACCENT = 'var(--accent)'

export function makeCardActions(
  data: PanelData,
  drag: DragOut,
  setCreator: (next: CreatorState | null) => void,
  setEditingId: (id: string | null) => void,
): NodeActions {
  return {
    onPick: store.selectNode,
    onStartDrag: drag.onCardDown,
    onStartWire: drag.onWireDown,
    onFold: (id) => {
      data.flip.captureFlip()
      void ops.toggleFold(id)
    },
    onOpenSrc: _jumpToSource,
    onStartEdit: (id) => {
      setCreator(null)
      setEditingId(id)
    },
    onSaveEdit: (id, vals) => {
      setEditingId(null)
      void ops.saveNodeEdit(id, {
        cardTitle: vals.title,
        note: vals.note,
        tagColor: vals.tagColor,
      })
    },
    onStopEdit: () => setEditingId(null),
    onHeight: data.onHeight,
  }
}

export function makeListActions(
  data: PanelData,
  drag: DragOut,
  cardActions: NodeActions,
  openCreator: (place: TopicPlace, refId: string | null) => void,
): OutlineActions {
  return {
    onPick: store.selectNode,
    onRowDown: drag.onRowDown,
    onFold: cardActions.onFold,
    onOpenSrc: _jumpToSource,
    onStartEdit: cardActions.onStartEdit,
    onSaveEdit: cardActions.onSaveEdit,
    onStopEdit: cardActions.onStopEdit,
    onNewTopic: () => openCreator(ops.TOPIC_PLACE.ROOT, data.snap.focusId),
  }
}

export function makeBatchOps(
  data: PanelData,
  openCreator: (place: TopicPlace, refId: string | null) => void,
  onEdit: (id: string) => void,
  onShape: BatchOps['onShape'],
): BatchOps {
  const singleId = data.singleNode?.id ?? null
  return {
    onGroup: () => {
      data.flip.captureFlip()
      void ops.groupSelected()
    },
    onMerge: () => {
      data.flip.captureFlip()
      void ops.mergeSelected()
    },
    onTag: (tone) => void ops.tagSelected(tone, singleId),
    onCards: () => _triggerCards(data),
    onRemove: () => {
      data.flip.captureFlip()
      void ops.removeSelected(singleId)
    },
    onStep: (id, act) => {
      data.flip.captureFlip()
      void ops.stepTreeNode(id, act)
    },
    onAddChild: (id) => openCreator(ops.TOPIC_PLACE.CHILD, id),
    onFrame: (id) => {
      data.flip.captureFlip()
      void ops.toggleFrame(id)
    },
    onFocus: (id) => {
      data.flip.captureFlip()
      store.focusBranch(id)
    },
    onShape,
    onEdit,
  }
}

export function runAutoGroup(captureFlip: () => void, setNudged: (v: boolean) => void): void {
  captureFlip()
  void ops.autoGroupBoard().then((changed) => {
    if (!changed) {
      setNudged(true)
      setTimeout(() => setNudged(false), NUDGE_MS)
    }
  })
}

export function submitTopic(
  creator: CreatorState | null,
  vals: EditValues,
  setCreator: (next: CreatorState | null) => void,
  captureFlip: () => void,
): void {
  if (!creator) {
    return
  }
  setCreator(null)
  captureFlip()
  void ops.createTopic({
    place: creator.place,
    refId: creator.refId,
    title: vals.title,
    note: vals.note,
    tagColor: vals.tagColor,
  })
}

function _triggerCards(data: PanelData): void {
  const fallback = data.singleNode?.id ?? data.snap.mountId
  const lead = data.singleNode ?? data.nodes.find((n) => n.id === data.snap.selectedIds[0])
  const color = lead ? (lead.color || tagVar(lead.tagColor)) : DEFAULT_ACCENT
  void ops.cardsFromPick(fallback).then((added) => {
    if (added > 0) {
      _flyBadge(data.sheetRef.current, color)
    }
  })
}

function _jumpToSource(anchor: Anchor): void {
  openSource({
    articleId: anchor.articleId,
    pid: anchor.pid,
    sid: anchor.sid ?? null,
  })
}

function _flyBadge(sheet: HTMLElement | null, color: string): void {
  const from = sheet?.querySelector(BATCH_SEL) ?? sheet
  const to = document.querySelector(REVIEW_FLY_SEL) ?? document.querySelector(ROOMS_SEL)
  flyBetween({
    from,
    to,
    color,
    onDone: () => bumpCardBadge(),
  })
}
