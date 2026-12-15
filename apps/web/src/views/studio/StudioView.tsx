import { useRef } from 'react'
import type { CSSProperties, PointerEvent, ReactElement, ReactNode, RefObject } from 'react'
import { ArtPicker } from '@/components/studio/ArtPicker'
import { PaperTabs } from '@/components/studio/PaperTabs'
import { SplitGutter } from '@/components/studio/SplitGutter'
import { StudioHeader } from '@/components/studio/StudioHeader'
import { DETENT } from '@/domain/studio/split'
import type { Detent } from '@/domain/studio/split'
import { studioAct, useStudio } from '@/views/studio/useStudio'
import type { StudioModel } from '@/views/studio/useStudio'

export interface StudioViewProps {
  readonly isMobile: boolean
  readonly renderReader: (onLocate: (nodeId: string) => void) => ReactNode
  readonly boardPane: ReactNode
}

interface HandleBind {
  readonly onDown: (ev: PointerEvent<HTMLButtonElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLButtonElement>) => void
  readonly onEnd: () => void
  readonly onCancel: () => void
}

const PROP_SPLIT = '--split'
const DRAG_MIN_PX = 120
const DRAG_TAP_PX = 5
const DETENT_FULL = 'full'
const DETENT_HALF = 'half'
const DETENT_PEEK = 'peek'

export function StudioView({ isMobile, renderReader, boardPane }: StudioViewProps): ReactElement {
  const model = useStudio()
  const stageRef = useRef<HTMLDivElement | null>(null)
  return (
    <section className="studio room-enter" aria-label="Study studio">
      <StudioTop model={model} />
      <PaperTabs
        articles={model.articles}
        activeId={model.app.route.articleId}
        pickerOpen={model.pickerOpen}
        onSelect={model.onSelectTab}
        onDrop={model.onDropTab}
        onReorder={model.onReorderTab}
        onTogglePicker={() => { model.setPickerOpen(!model.pickerOpen) }}
      />
      {model.pickerOpen ? (
        <ArtPicker
          articles={model.feeds.articles}
          boundIds={model.boundIds}
          onPick={model.onPickArt}
          onClose={() => { model.setPickerOpen(false) }}
        />
      ) : null}
      <StudioStage
        model={model}
        isMobile={isMobile}
        stageRef={stageRef}
        renderReader={renderReader}
        boardPane={boardPane}
      />
    </section>
  )
}

function StudioTop({ model }: { readonly model: StudioModel }): ReactElement {
  const { app, board, reader } = model
  return (
    <StudioHeader
      board={board.view?.board ?? board.board}
      boards={board.boards}
      hasArticle={Boolean(app.route.articleId)}
      cleanOn={reader.detail?.cleanOn ?? true}
      cleanReady={reader.cleanReady}
      bilingual={app.prefs.bilingual}
      transErr={reader.transErr}
      starred={reader.detail?.starred ?? false}
      typeOpen={studioAct.isTypeOpen(app.panel)}
      onShelf={studioAct.openShelf}
      onSwitchBoard={model.onSwitchBoard}
      onNewBoard={model.onNewBoard}
      onClean={studioAct.toggleClean}
      onTrans={studioAct.toggleBilingual}
      onStar={studioAct.toggleStar}
      onType={studioAct.toggleType}
    />
  )
}

function StudioStage({
  model,
  isMobile,
  stageRef,
  renderReader,
  boardPane,
}: {
  readonly model: StudioModel
  readonly isMobile: boolean
  readonly stageRef: RefObject<HTMLDivElement | null>
  readonly renderReader: StudioViewProps['renderReader']
  readonly boardPane: ReactNode
}): ReactElement {
  const onLocate = (): void => {
    if (isMobile && model.detent === DETENT.PEEK) {
      model.setDetent(DETENT.HALF)
    }
  }
  return (
    <div
      ref={stageRef}
      className="studio-stage"
      data-reset={model.resetting || undefined}
      style={_splitStyle(model.split)}
    >
      <div className="studio-left">{renderReader(onLocate)}</div>
      {!isMobile ? (
        <SplitGutter
          split={model.split}
          stageRef={stageRef}
          onChange={model.onSplit}
        />
      ) : null}
      <SheetHost model={model} isMobile={isMobile} stageRef={stageRef} boardPane={boardPane} />
    </div>
  )
}

function SheetHost({
  model,
  isMobile,
  stageRef,
  boardPane,
}: {
  readonly model: StudioModel
  readonly isMobile: boolean
  readonly stageRef: RefObject<HTMLDivElement | null>
  readonly boardPane: ReactNode
}): ReactElement {
  const sheetRef = useRef<HTMLElement | null>(null)
  const drag = useHandleDrag(model, stageRef, sheetRef)
  const inlineStyle = isMobile && model.dragPx !== null
    ? { height: `${String(model.dragPx)}px` }
    : undefined

  return (
    <section
      ref={sheetRef}
      className="studio-sheet"
      aria-label="Notebook"
      data-detent={_detentName(model.detent)}
      data-dragging={model.dragPx !== null || undefined}
      style={inlineStyle}
    >
      <button
        type="button"
        className="sheet-handle"
        aria-label="Resize sheet"
        onPointerDown={drag.onDown}
        onPointerMove={drag.onMove}
        onPointerUp={drag.onEnd}
        onPointerCancel={drag.onCancel}
      />
      {boardPane}
    </section>
  )
}

function useHandleDrag(
  model: StudioModel,
  stageRef: RefObject<HTMLDivElement | null>,
  sheetRef: RefObject<HTMLElement | null>,
): HandleBind {
  const dragRef = useRef<{ startY: number; baseH: number; moved: boolean } | null>(null)

  const onDown = (ev: PointerEvent<HTMLButtonElement>): void => {
    const baseH = sheetRef.current?.offsetHeight ?? DRAG_MIN_PX
    dragRef.current = { startY: ev.clientY, baseH, moved: false }
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      // 合成事件缺少活动指针时静默跳过
    }
  }
  const onMove = (ev: PointerEvent<HTMLButtonElement>): void => {
    const cur = dragRef.current
    const maxH = stageRef.current?.clientHeight ?? window.innerHeight
    if (!cur) {
      return
    }
    const dy = cur.startY - ev.clientY
    if (Math.abs(dy) > DRAG_TAP_PX) {
      cur.moved = true
    }
    model.setDragPx(Math.min(maxH, Math.max(DRAG_MIN_PX, Math.round(cur.baseH + dy))))
  }
  const onEnd = (): void => {
    const cur = dragRef.current
    dragRef.current = null
    if (!cur?.moved) {
      model.setDragPx(null)
      model.onCycleDetent()
      return
    }
    const maxH = stageRef.current?.clientHeight ?? window.innerHeight
    model.setDragPx(null)
    model.onSnapDetent(sheetRef.current?.offsetHeight ?? cur.baseH, maxH)
  }
  const onCancel = (): void => {
    dragRef.current = null
    model.setDragPx(null)
  }
  return { onDown, onMove, onEnd, onCancel }
}

function _detentName(detent: Detent): string {
  if (detent === DETENT.FULL) {
    return DETENT_FULL
  }
  if (detent === DETENT.HALF) {
    return DETENT_HALF
  }
  return DETENT_PEEK
}

function _splitStyle(split: number): CSSProperties {
  const style: CSSProperties & Record<string, string> = {
    [PROP_SPLIT]: `${String(split)}%`,
  }
  return style
}
