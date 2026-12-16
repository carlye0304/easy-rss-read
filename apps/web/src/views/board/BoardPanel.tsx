import type { PointerEvent as ReactPointerEvent, ReactElement, RefObject } from 'react'
import { BatchBar } from '@/components/board/BatchBar'
import { DragOverlay } from '@/components/board/DragOverlay'
import { MapStage } from '@/components/board/MapStage'
import { InlineEditor } from '@/components/board/NodeParts'
import { OutlineList } from '@/components/board/OutlineList'
import { SheetTools } from '@/components/board/SheetTools'
import { SHEET_VIEW } from '@/domain/route'
import { useApp } from '@/store/app-store'
import { BoardInkHost, CanvasDockHost } from '@/views/board/free/InkHost'
import { useBoardPanel } from '@/views/board/useBoardPanel'
import type { PanelModel } from '@/views/board/useBoardPanel'
import '@/styles/board-all.css'

export interface BoardPanelProps {
  readonly compact: boolean
}

const DEFAULT_TITLE = 'Tree'
const FIT_MS = 200
const EDGE_PX = 72
const ATTR_TOP = 'edgeTop'
const ATTR_BOT = 'edgeBot'
const FLAG_ON = '1'

export function BoardPanel({ compact }: BoardPanelProps): ReactElement {
  const { focusMode } = useApp()
  const model = useBoardPanel()
  const { data, drag } = model
  const edge = _edgeHandlers(focusMode, data.sheetRef)

  return (
    <div
      ref={data.sheetRef}
      className="board-sheet"
      data-style={data.canvasStyle}
      data-compact={compact || undefined}
      aria-label={data.title || DEFAULT_TITLE}
      onKeyDown={model.onSheetKey}
      onPointerMove={edge.onMove}
      onPointerLeave={edge.onLeave}
    >
      <SheetTools
        view={data.viewMode}
        multi={data.snap.multi}
        nudged={model.nudged}
        crumbs={data.crumbs}
        onView={data.changeView}
        onFlipSide={compact ? undefined : data.onFlipSide}
        onAutoGroup={model.onAutoGroup}
        onToggleMulti={model.onToggleMulti}
        onNewTopic={model.onNewRoot}
        onCrumb={model.onCrumb}
      />
      <TopicModal model={model} />
      <PanelStage model={model} compact={compact} />
      <BatchBar count={data.snap.selectedIds.length} multi={data.snap.multi} singleNode={data.singleNode} {...model.batchOps} />
      <DragOverlay ghost={drag.ghost} insertBar={drag.insertBar} />
    </div>
  )
}

interface EdgeOps {
  readonly onMove?: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onLeave?: () => void
}

function _edgeHandlers(focusMode: boolean, sheetRef: RefObject<HTMLDivElement | null>): EdgeOps {
  if (!focusMode) {
    return {}
  }
  return {
    onMove: (ev) => {
      const el = sheetRef.current
      if (!el) {
        return
      }
      _syncFlag(el, ATTR_TOP, ev.clientY <= EDGE_PX)
      _syncFlag(el, ATTR_BOT, window.innerHeight - ev.clientY <= EDGE_PX)
    },
    onLeave: () => {
      const el = sheetRef.current
      if (el) {
        delete el.dataset[ATTR_TOP]
        delete el.dataset[ATTR_BOT]
      }
    },
  }
}

function _syncFlag(el: HTMLDivElement, key: string, on: boolean): void {
  if (on && !el.dataset[key]) {
    el.dataset[key] = FLAG_ON
  } else if (!on && el.dataset[key]) {
    delete el.dataset[key]
  }
}

function TopicModal({ model }: { readonly model: PanelModel }): ReactElement | null {
  if (!model.creator) {
    return null
  }
  return (
    <div className="board-topic-pop">
      <InlineEditor
        init={{ title: '', note: '', tagColor: model.creator.tagColor }}
        onSave={model.onCreateTopic}
        onCancel={model.onCloseTopic}
      />
    </div>
  )
}

function PanelStage({ model, compact }: { readonly model: PanelModel; readonly compact: boolean }): ReactElement {
  const { data, drag } = model
  if (data.viewMode === SHEET_VIEW.OUTLINE) {
    return (
      <OutlineList
        title={data.title}
        compact={compact}
        canvasWidth={data.flip.canvasSize.w}
        canvasRef={data.canvasRef}
        worldRef={data.worldRef}
        rows={data.rows}
        swipeOf={drag.swipeOf}
        visualOf={model.visualOf}
        actions={model.outlineActions}
        onClearSel={model.onClearSel}
      />
    )
  }
  return <MapView model={model} />
}

function MapView({ model }: { readonly model: PanelModel }): ReactElement {
  const { data, drag } = model
  const boardId = data.snap.view?.board.id ?? data.snap.board?.id ?? ''
  return (
    <MapStage
      title={data.title}
      theme={data.theme}
      canvasRef={data.canvasRef}
      worldRef={data.worldRef}
      liveInkRef={model.liveInkRef}
      scene={model.scene}
      shapeActive={model.shapeActive}
      layout={data.layout}
      relEdges={data.relEdges}
      viewport={data.flip.viewport}
      canvasW={data.flip.canvasSize.w}
      canvasH={data.flip.canvasSize.h}
      panAnimMs={data.flip.panMs}
      panning={drag.panning}
      dock={<CanvasDockHost boardId={boardId} />}
      inkLayer={(
        <BoardInkHost
          boardId={boardId}
          canvasRef={data.canvasRef}
          liveInkRef={model.liveInkRef}
          scene={model.scene}
          getVp={data.flip.getVp}
        />
      )}
      visualOf={model.visualOf}
      actions={model.cardActions}
      onCanvasDown={model.onCanvasDown}
      onCanvasClick={drag.onCanvasClick}
      onWheel={drag.onWheel}
      onZoomStep={data.flip.zoomStep}
      onFit={() => data.flip.fitNow(FIT_MS)}
      onDropRel={model.onDropRel}
      onEditRel={model.onEditRel}
    />
  )
}
