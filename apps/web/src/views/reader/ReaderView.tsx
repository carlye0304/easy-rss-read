import { useMemo, useRef, useState } from 'react'
import type { ReactElement, RefObject } from 'react'
import { ParaBlock } from '@/components/reader/ParaBlock'
import type { ParaBlockProps } from '@/components/reader/ParaBlock'
import { indexNodeHits } from '@/domain/studio/split'
import type { HitIndex } from '@/domain/studio/split'
import { indexMarks } from '@/domain/words'
import { useApp } from '@/store/app-store'
import { revealNode, useBoard } from '@/store/board-store'
import { activeParas, toggleSentPin, useReader } from '@/store/reader-store'
import { closeLook, lookupAt, toggleCardAt, toggleExcerptAt } from '@/store/study-actions'
import { ReaderGuideEnd, ReaderGuideTop, useArtFocus } from '@/views/reader/ReaderGuide'
import { ArticleInkHost, ReaderOverlays } from '@/views/reader/ReaderOverlays'
import { useRailHover } from '@/views/reader/useRailHover'
import { trackScroll, useReaderPos } from '@/views/reader/useReaderScroll'
import type { AnchorSnap } from '@/views/reader/useReaderScroll'

const BASE_HUE = 'yellow'

export interface ReaderViewProps {
  readonly onLocateNode?: (nodeId: string) => void
}

export function ReaderView({ onLocateNode }: ReaderViewProps): ReactElement {
  const app = useApp()
  const snap = useReader()
  const board = useBoard()
  const viewRef = useRef<HTMLDivElement | null>(null)
  const anchorRef = useRef<AnchorSnap | null>(null)
  const lockRef = useRef(0)
  const [zoomSrc, setZoomSrc] = useState<string | null>(null)
  const rail = useRailHover()
  const boardId = _pickBoardId(board.view?.board.id, board.board?.id, app.prefs.boardId)
  const hits = _useHits(board.view?.nodes, snap.detail?.id, board.board?.color)

  useReaderPos({
    articleId: app.route.articleId,
    pid: app.route.pid,
    sid: app.route.sid,
    pulseAt: snap.pulseAt,
    detail: snap.detail,
    cleanOn: _isCleanOn(snap.detail),
    bilingual: app.prefs.bilingual,
    fontSize: app.prefs.fontSize,
    lookBoxBottom: snap.look?.box.bottom ?? null,
    viewRef,
    lockRef,
    anchorRef,
  })

  if (!snap.detail) {
    return <section className="reader reader-empty" aria-busy={snap.loading} />
  }

  return (
    <ReaderSection
      detail={snap.detail}
      boardId={boardId}
      hits={hits}
      bilingual={app.prefs.bilingual}
      hasLook={Boolean(snap.look)}
      rail={rail}
      zoomSrc={zoomSrc}
      setZoomSrc={setZoomSrc}
      viewRef={viewRef}
      anchorRef={anchorRef}
      lockRef={lockRef}
      onLocateNode={onLocateNode}
    />
  )
}

type LoadedArt = NonNullable<ReturnType<typeof useReader>['detail']>

interface SectionProps {
  readonly detail: LoadedArt
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly bilingual: boolean
  readonly hasLook: boolean
  readonly rail: ReturnType<typeof useRailHover>
  readonly zoomSrc: string | null
  readonly setZoomSrc: (src: string | null) => void
  readonly viewRef: RefObject<HTMLDivElement | null>
  readonly anchorRef: RefObject<AnchorSnap | null>
  readonly lockRef: RefObject<number>
  readonly onLocateNode: ((nodeId: string) => void) | undefined
}

function ReaderSection(props: SectionProps): ReactElement {
  const lastTopRef = useRef(0)
  return (
    <section
      className="reader"
      aria-label="Reading"
      onMouseLeave={() => { props.rail.onHover(null) }}
      onClick={() => { if (props.hasLook) { closeLook() } }}
    >
      <div
        ref={props.viewRef}
        className="reader-scroll"
        onScroll={(ev) => {
          trackScroll({
            host: ev.currentTarget,
            lastTopRef,
            anchorRef: props.anchorRef,
            lockRef: props.lockRef,
            onScrollDown: _noop,
            hasLook: props.hasLook,
          })
        }}
      >
        <ArticleBody
          detail={props.detail}
          boardId={props.boardId}
          hits={props.hits}
          bilingual={props.bilingual}
          onHover={props.rail.onHover}
          onLocate={(nodeId) => {
            revealNode(nodeId)
            props.onLocateNode?.(nodeId)
          }}
          onZoom={props.setZoomSrc}
        />
      </div>
      <ReaderOverlays
        detail={props.detail}
        boardId={props.boardId}
        hits={props.hits}
        rail={props.rail.target}
        zoomSrc={props.zoomSrc}
        onHold={props.rail.onHold}
        onCloseLook={closeLook}
        onCloseZoom={() => { props.setZoomSrc(null) }}
      />
    </section>
  )
}

interface BodyProps {
  readonly detail: LoadedArt
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly bilingual: boolean
  readonly onHover: ParaBlockProps['onHover']
  readonly onLocate: (nodeId: string) => void
  readonly onZoom: (src: string) => void
}

function ArticleBody(props: BodyProps): ReactElement {
  const app = useApp()
  const snap = useReader()
  const marks = useMemo(() => indexMarks(props.detail.words), [props.detail.words])
  const paras = activeParas(props.detail)
  const focusPid = !app.route.sid ? app.route.pid : null
  const focusMap = useArtFocus(props.detail.id)
  const colRef = useRef<HTMLElement | null>(null)

  return (
    <article ref={colRef} className="article-col" lang="en">
      <ArticleInkHost articleId={props.detail.id} colRef={colRef} />
      <ReaderGuideTop detail={props.detail} />
      {paras.map((para) => (
        <ParaBlock
          key={para.pid}
          para={para}
          boardId={props.boardId}
          hits={props.hits}
          marks={marks}
          cards={props.detail.cards}
          excerpts={props.detail.excerpts}
          trans={snap.transMap[para.pid]}
          sentPin={snap.sentPin}
          bilingual={props.bilingual}
          phraseChunk={app.prefs.phraseChunk}
          scopeSid={snap.look?.sid ?? null}
          activeWord={snap.look?.word.toLowerCase() ?? null}
          hoverSid={snap.hoverSid}
          focusSid={snap.focusSid}
          pulseSid={snap.pulseSid}
          sweepSid={snap.sweepSid}
          focusPara={focusPid === para.pid}
          focusTag={focusMap.get(para.pid)}
          onHover={props.onHover}
          onWord={_openWord}
          onLocate={props.onLocate}
          onUnpin={_unpinSent}
          onCard={_cardSent}
          onExcerpt={_excerptSent}
          onZoomImg={props.onZoom}
        />
      ))}
      <ReaderGuideEnd articleId={props.detail.id} />
    </article>
  )
}

function _useHits(
  nodes: ReturnType<typeof useBoard>['view'] extends infer V
    ? V extends { nodes: infer N } ? N : undefined
    : undefined,
  artId: string | undefined,
  color: string | undefined,
): HitIndex {
  return useMemo(
    () => indexNodeHits(nodes ?? [], artId ?? '', color ?? BASE_HUE),
    [nodes, artId, color],
  )
}

function _pickBoardId(
  viewId: string | undefined,
  curId: string | undefined,
  prefId: string | null,
): string | null {
  return viewId ?? curId ?? prefId
}

function _isCleanOn(detail: LoadedArt | null): boolean {
  return detail ? detail.cleanOn : true
}

function _noop(): void {
  // 工作台顶栏常驻，不需要随滚隐去
}

const _openWord: ParaBlockProps['onWord'] = (tap) => {
  void lookupAt({
    word: tap.word,
    sid: tap.sid,
    pid: tap.pid,
    sentence: tap.sentence,
    box: { top: tap.top, left: tap.left, width: tap.width, bottom: tap.bottom },
  })
}

function _unpinSent(pid: string, sid: string, text: string): void {
  void toggleSentPin(pid, sid, text)
}

function _cardSent(sid: string): void {
  void toggleCardAt(sid)
}

function _excerptSent(pid: string, sid: string): void {
  void toggleExcerptAt(pid, sid)
}
