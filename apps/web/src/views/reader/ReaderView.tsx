import { useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { ArtDetail } from '@easy-rss/shared'
import { ArticleHead } from '@/components/reader/ArticleHead'
import { ParaBlock } from '@/components/reader/ParaBlock'
import type { ParaBlockProps } from '@/components/reader/ParaBlock'
import { indexMarks } from '@/domain/words'
import { useApp } from '@/store/app-store'
import { useBoard } from '@/store/board-store'
import { activeParas, toggleSentPin, useReader } from '@/store/reader-store'
import { closeLook, lookupAt, toggleCardAt, toggleExcerptAt } from '@/store/study-actions'
import { ReaderOverlays } from '@/views/reader/ReaderOverlays'
import { useRailHover } from '@/views/reader/useRailHover'
import type { RailState } from '@/views/reader/useRailHover'
import { trackScroll, useReaderPos } from '@/views/reader/useReaderScroll'
import type { AnchorSnap } from '@/views/reader/useReaderScroll'

export interface ReaderViewProps {
  readonly onScrollDown: (down: boolean) => void
}

export function ReaderView({ onScrollDown }: ReaderViewProps): ReactElement {
  const app = useApp()
  const snap = useReader()
  const board = useBoard()
  const viewRef = useRef<HTMLDivElement | null>(null)
  const anchorRef = useRef<AnchorSnap | null>(null)
  const lockRef = useRef(0)
  const lastTopRef = useRef(0)
  const [zoomSrc, setZoomSrc] = useState<string | null>(null)
  const rail = useRailHover()
  const boardId = board.board?.id ?? app.prefs.boardId

  useReaderPos({
    articleId: app.route.articleId,
    pid: app.route.pid,
    sid: app.route.sid,
    detail: snap.detail,
    cleanOn: snap.detail?.cleanOn ?? true,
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
    <section className="reader" onMouseLeave={() => { rail.onHover(null) }} onClick={() => { if (snap.look) { closeLook() } }}>
      <div
        ref={viewRef}
        className="reader-scroll"
        onScroll={(ev) => {
          _onScroll(ev.currentTarget, lastTopRef, anchorRef, lockRef, { onScrollDown, hasLook: Boolean(snap.look) })
        }}
      >
        <ArticleBody detail={snap.detail} boardId={boardId} bilingual={app.prefs.bilingual} onHover={rail.onHover} onZoom={setZoomSrc} />
      </div>
      <ReaderOverlays detail={snap.detail} boardId={boardId} rail={rail.target} zoomSrc={zoomSrc} onHold={rail.onHold} onCloseLook={closeLook} onCloseZoom={() => { setZoomSrc(null) }} />
    </section>
  )
}

function ArticleBody({
  detail,
  boardId,
  bilingual,
  onHover,
  onZoom,
}: {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly bilingual: boolean
  readonly onHover: RailState['onHover']
  readonly onZoom: (src: string) => void
}): ReactElement {
  const snap = useReader()
  const marks = useMemo(() => indexMarks(detail.words), [detail.words])
  const paras = activeParas(detail)
  const now = Date.now()
  return (
    <article className="article-col" lang="en">
      <ArticleHead detail={detail} now={now} />
      {paras.map((para) => (
        <ParaBlock
          key={para.pid}
          para={para}
          boardId={boardId}
          marks={marks}
          cards={detail.cards}
          excerpts={detail.excerpts}
          trans={snap.transMap[para.pid]}
          sentPin={snap.sentPin}
          bilingual={bilingual}
          scopeSid={snap.look?.sid ?? null}
          activeWord={snap.look?.word.toLowerCase() ?? null}
          hoverSid={snap.hoverSid}
          focusSid={snap.focusSid}
          pulseSid={snap.pulseSid}
          onHover={onHover}
          onWord={_openWord}
          onUnpin={_unpinSent}
          onCard={_cardSent}
          onExcerpt={_excerptSent}
          onZoomImg={onZoom}
        />
      ))}
    </article>
  )
}

function _onScroll(
  host: HTMLDivElement,
  lastTopRef: { current: number },
  anchorRef: { current: AnchorSnap | null },
  lockRef: { current: number },
  extra: { readonly onScrollDown: (down: boolean) => void; readonly hasLook: boolean },
): void {
  trackScroll({
    host,
    lastTopRef,
    anchorRef,
    lockRef,
    onScrollDown: extra.onScrollDown,
    hasLook: extra.hasLook,
  })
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
