import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { BatchBar } from '@/components/board/BatchBar'
import { DragOverlay } from '@/components/board/DragOverlay'
import { MapStage } from '@/components/board/MapStage'
import { InlineEditor } from '@/components/board/NodeParts'
import { OutlineList } from '@/components/board/OutlineList'
import { SheetTools } from '@/components/board/SheetTools'
import { SHEET_VIEW } from '@/domain/route'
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

export function BoardPanel({ compact }: BoardPanelProps): ReactElement {
  const model = useBoardPanel()
  const { data, drag } = model
  const [edgeTop, setEdgeTop] = useState(false)
  const [edgeBot, setEdgeBot] = useState(false)

  const onMove = (ev: ReactPointerEvent<HTMLDivElement>): void => {
    const rect = ev.currentTarget.getBoundingClientRect()
    const relY = ev.clientY - rect.top
    const nearTop = relY <= EDGE_PX
    const nearBot = rect.height - relY <= EDGE_PX
    if (nearTop !== edgeTop) { setEdgeTop(nearTop) }
    if (nearBot !== edgeBot) { setEdgeBot(nearBot) }
  }

  return (
    <div
      ref={data.sheetRef}
      className="board-sheet"
      data-style={data.canvasStyle}
      data-compact={compact || undefined}
      data-edge-top={edgeTop || undefined}
      data-edge-bot={edgeBot || undefined}
      aria-label={data.title || DEFAULT_TITLE}
      onKeyDown={model.onSheetKey}
      onPointerMove={onMove}
      onPointerLeave={() => {
        setEdgeTop(false)
        setEdgeBot(false)
      }}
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
  const boardId = data.snap.view?.board.id ?? data.snap.board?.id ?? ''
  return (
    <MapStage
      title={data.title}
      canvasRef={data.canvasRef}
      worldRef={data.worldRef}
      layout={data.layout}
      relEdges={data.relEdges}
      guides={model.guides}
      liveBox={model.liveBox}
      wire={drag.wire}
      marquee={drag.marquee}
      viewport={data.flip.viewport}
      panAnimMs={data.flip.panMs}
      panning={drag.panning}
      dock={<CanvasDockHost boardId={boardId} onAddShape={model.onAddShape} />}
      inkLayer={<BoardInkHost boardId={boardId} canvasRef={data.canvasRef} viewport={data.flip.viewport} />}
      visualOf={model.visualOf}
      actions={model.cardActions}
      onCanvasDown={drag.onCanvasDown}
      onCanvasClick={drag.onCanvasClick}
      onWheel={drag.onWheel}
      onZoomStep={data.flip.zoomStep}
      onFit={() => data.flip.fitNow(FIT_MS)}
      onDropRel={model.onDropRel}
      onEditRel={model.onEditRel}
      onNewTopic={model.onNewRoot}
    />
  )
}
