import { useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactElement, ReactNode, RefObject } from 'react'
import { Minimize2, PanelRight } from 'lucide-react'
import { ArtPicker } from '@/components/studio/ArtPicker'
import { SplitGutter } from '@/components/studio/SplitGutter'
import { StudioHeader } from '@/components/studio/StudioHeader'
import { DETENT } from '@/domain/studio/split'
import type { Detent } from '@/domain/studio/split'
import { MAP_SIDE } from '@/util/split-pref'
import { studioAct, useStudio } from '@/views/studio/useStudio'
import type { StudioModel } from '@/views/studio/useStudio'

export interface StudioViewProps {
  readonly isMobile: boolean
  readonly renderReader: (onLocate: (nodeId: string) => void) => ReactNode
  readonly boardPane: ReactNode
  readonly briefPane: ReactNode
  readonly islandPane: ReactNode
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
const REVEAL_Y_PX = 28
const KEEP_Y_PX = 160

export function StudioView({
  isMobile,
  renderReader,
  boardPane,
  briefPane,
  islandPane,
}: StudioViewProps): ReactElement {
  const model = useStudio()
  const stageRef = useRef<HTMLDivElement | null>(null)
  const focus = model.app.focusMode
  const bar = _useFocusBar(focus, studioAct.isTypeOpen(model.app.panel))

  return (
    <section
      className="studio room-enter"
      aria-label="Study studio"
      data-focus-bar={bar.showTop || undefined}
      onPointerMove={bar.onMove}
    >
      <StudioTop model={model} />
      {focus && !bar.showTop ? <FocusControls mapOpen={studioAct.isMapOpen(model.app.side)} /> : null}
      {model.pickerOpen ? (
        <ArtPicker
          articles={model.feeds.articles}
          boundIds={model.boundIds}
          onPick={model.onPickArt}
          onClose={() => { model.setPickerOpen(false) }}
        />
      ) : null}
      {model.briefMode ? briefPane : (
        <>
          <StudioStage
            model={model}
            isMobile={isMobile}
            stageRef={stageRef}
            renderReader={renderReader}
            boardPane={boardPane}
          />
          {islandPane}
        </>
      )}
    </section>
  )
}

function FocusControls({ mapOpen }: { readonly mapOpen: boolean }): ReactElement {
  return (
    <div className="focus-controls" role="toolbar" aria-label="Immersive controls">
      <button type="button" className="focus-btn" aria-label="Mind map" aria-pressed={mapOpen} title="Mind map" onClick={studioAct.toggleMap}>
        <PanelRight size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button type="button" className="focus-btn" aria-label="Exit immersive focus" title="Esc / F" onClick={studioAct.exitFocus}>
        <Minimize2 size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )
}

function _useFocusBar(
  focus: boolean,
  typeOpen: boolean,
): { readonly showTop: boolean; readonly onMove: (ev: PointerEvent<HTMLElement>) => void } {
  const [barShown, setBarShown] = useState(false)
  const onMove = (ev: PointerEvent<HTMLElement>): void => {
    if (!focus) {
      return
    }
    if (ev.clientY <= REVEAL_Y_PX) {
      setBarShown(true)
    } else if (barShown && ev.clientY > KEEP_Y_PX) {
      setBarShown(false)
    }
  }
  return { showTop: !focus || barShown || typeOpen, onMove }
}

function StudioTop({ model }: { readonly model: StudioModel }): ReactElement {
  const { app, board, reader } = model
  return (
    <StudioHeader
      board={board.view?.board ?? board.board}
      boards={board.boards}
      articles={model.articles}
      activeArtId={app.route.articleId}
      mapOpen={studioAct.isMapOpen(app.side)}
      mapSide={app.mapSide}
      tutorOpen={model.islandOpen}
      cleanOn={reader.detail?.cleanOn ?? true}
      cleanReady={reader.cleanReady}
      bilingual={app.prefs.bilingual}
      transErr={reader.transErr}
      starred={reader.detail?.starred ?? false}
      typeOpen={studioAct.isTypeOpen(app.panel)}
      focusMode={app.focusMode}
      onShelf={studioAct.openShelf}
      onSwitchBoard={model.onSwitchBoard}
      onNewBoard={model.onNewBoard}
      onSelectArt={model.onSelectTab}
      onDropArt={model.onDropTab}
      onAddArt={() => { model.setPickerOpen(true) }}
      onToggleMap={studioAct.toggleMap}
      onToggleTutor={studioAct.toggleTutor}
      onClean={studioAct.toggleClean}
      onTrans={studioAct.toggleBilingual}
      onStar={studioAct.toggleStar}
      onType={studioAct.toggleType}
      onSettings={studioAct.openSettings}
      onToggleFocus={studioAct.toggleFocus}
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
  const showMap = studioAct.isMapOpen(model.app.side)
  const mapLeft = model.app.mapSide === MAP_SIDE.LEFT
  const onLocate = (): void => {
    studioAct.openMap()
    if (isMobile && model.detent === DETENT.PEEK) {
      model.setDetent(DETENT.HALF)
    }
  }
  return (
    <div
      ref={stageRef}
      className="studio-stage"
      data-solo={!showMap || undefined}
      data-map-side={mapLeft ? MAP_SIDE.LEFT : undefined}
      data-reset={model.resetting || undefined}
      style={showMap ? _splitStyle(model.split) : undefined}
    >
      <div className="studio-left">{renderReader(onLocate)}</div>
      {showMap && !isMobile ? (
        <SplitGutter
          split={model.split}
          flipped={mapLeft}
          stageRef={stageRef}
          onChange={model.onSplit}
        />
      ) : null}
      {showMap ? (
        <SheetHost model={model} isMobile={isMobile} stageRef={stageRef} boardPane={boardPane} />
      ) : null}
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
