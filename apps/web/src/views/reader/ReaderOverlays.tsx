import { useEffect } from 'react'
import type { ReactElement, RefObject } from 'react'
import { INK_SCOPE } from '@easy-rss/shared'
import type { ArtDetail } from '@easy-rss/shared'
import { InkLayer } from '@/components/board/InkLayer'
import { WordBubble } from '@/components/reader/WordBubble'
import { findSentHit } from '@/domain/studio/split'
import type { HitIndex } from '@/domain/studio/split'
import { findCardMark } from '@/domain/words'
import { eraseInkBatch, inkKey, loadInk, saveInkStroke, useInk } from '@/store/canvas/ink-store'
import { toggleSentPin, useReader } from '@/store/reader-store'
import type { WordLook } from '@/store/reader-store'
import { toggleCardAt, toggleExcerptAt } from '@/store/study-actions'
import { speak } from '@/util/speech'

export interface OverlaysProps {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly zoomSrc: string | null
  readonly onCloseLook: () => void
  readonly onCloseZoom: () => void
}

export function ReaderOverlays({
  detail,
  boardId,
  hits,
  zoomSrc,
  onCloseLook,
  onCloseZoom,
}: OverlaysProps): ReactElement {
  const snap = useReader()
  return (
    <>
      {snap.look ? (
        <LookLayer
          detail={detail}
          boardId={boardId}
          hits={hits}
          look={snap.look}
          sentPin={snap.sentPin}
          onClose={onCloseLook}
        />
      ) : null}
      {zoomSrc ? (
        <div className="lightbox" onClick={onCloseZoom}>
          <img src={zoomSrc} alt="" />
        </div>
      ) : null}
    </>
  )
}

export function ArticleInkHost({
  articleId,
  colRef,
}: {
  readonly articleId: string
  readonly colRef: RefObject<HTMLElement | null>
}): ReactElement {
  const ink = useInk()
  const strokes = ink.buckets[inkKey(INK_SCOPE.ARTICLE, articleId)] ?? []

  useEffect(() => {
    void loadInk(INK_SCOPE.ARTICLE, articleId)
  }, [articleId])

  return (
    <InkLayer
      hostRef={colRef}
      strokes={strokes}
      mode={ink.mode}
      color={ink.color}
      penW={ink.penW}
      markerW={ink.markerW}
      eraserR={ink.eraserR}
      toLocal={(client, rect) => ({ x: client.x - rect.left, y: client.y - rect.top })}
      onSave={(tool, pts) => { void saveInkStroke(INK_SCOPE.ARTICLE, articleId, tool, pts) }}
      onErase={(ids) => { void eraseInkBatch(INK_SCOPE.ARTICLE, articleId, ids) }}
    />
  )
}

function LookLayer({
  detail,
  boardId,
  hits,
  look,
  sentPin,
  onClose,
}: {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly look: WordLook
  readonly sentPin: Readonly<Record<string, string>>
  readonly onClose: () => void
}): ReactElement {
  const hit = findSentHit(hits, detail.excerpts, boardId, { pid: look.pid, sid: look.sid })
  const card = findCardMark(detail.cards, look.sid)
  const wordIn = Boolean(look.info?.cardId)
  return (
    <WordBubble
      word={look.word}
      sentence={look.sentence}
      box={look.box}
      info={look.info}
      loading={look.loading}
      inCard={wordIn || Boolean(card)}
      excerpted={Boolean(hit)}
      pinned={Boolean(sentPin[look.sid])}
      onSpeak={(word) => { speak(word) }}
      onCard={() => { void toggleCardAt(look.sid, look.word) }}
      onExcerpt={() => { void toggleExcerptAt(look.pid, look.sid) }}
      onPin={() => { void toggleSentPin(look.pid, look.sid, look.sentence) }}
      onClose={onClose}
    />
  )
}
