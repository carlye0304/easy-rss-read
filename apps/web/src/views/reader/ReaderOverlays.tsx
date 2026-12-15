import type { ReactElement } from 'react'
import type { ArtDetail } from '@easy-rss/shared'
import { SentRail } from '@/components/reader/SentRail'
import type { RailTarget } from '@/components/reader/SentRail'
import { WordBubble } from '@/components/reader/WordBubble'
import { findSentHit } from '@/domain/studio/split'
import type { HitIndex } from '@/domain/studio/split'
import { findCardMark } from '@/domain/words'
import { toggleSentPin, useReader } from '@/store/reader-store'
import type { WordLook } from '@/store/reader-store'
import { toggleCardAt, toggleExcerptAt } from '@/store/study-actions'
import { speak } from '@/util/speech'

export interface OverlaysProps {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly rail: RailTarget | null
  readonly zoomSrc: string | null
  readonly onHold: (hold: boolean) => void
  readonly onCloseLook: () => void
  readonly onCloseZoom: () => void
}

export function ReaderOverlays({
  detail,
  boardId,
  hits,
  rail,
  zoomSrc,
  onHold,
  onCloseLook,
  onCloseZoom,
}: OverlaysProps): ReactElement {
  const snap = useReader()
  return (
    <>
      {rail ? (
        <RailLayer
          detail={detail}
          boardId={boardId}
          hits={hits}
          rail={rail}
          sentPin={snap.sentPin}
          onHold={onHold}
        />
      ) : null}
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

function RailLayer({
  detail,
  boardId,
  hits,
  rail,
  sentPin,
  onHold,
}: {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly rail: RailTarget
  readonly sentPin: Readonly<Record<string, string>>
  readonly onHold: (hold: boolean) => void
}): ReactElement {
  const hit = findSentHit(hits, detail.excerpts, boardId, { pid: rail.pid, sid: rail.sid })
  return (
    <SentRail
      target={rail}
      pinned={Boolean(sentPin[rail.sid])}
      inCard={Boolean(findCardMark(detail.cards, rail.sid))}
      excerpted={Boolean(hit)}
      onHold={onHold}
      onPin={(item) => {
        void toggleSentPin(item.pid, item.sid, item.text)
      }}
      onCard={(sid) => {
        void toggleCardAt(sid)
      }}
      onExcerpt={(pid, sid) => {
        void toggleExcerptAt(pid, sid)
      }}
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
  return (
    <WordBubble
      word={look.word}
      sentence={look.sentence}
      box={look.box}
      info={look.info}
      loading={look.loading}
      pinned={Boolean(sentPin[look.sid])}
      inCard={_wordSaved(detail, look)}
      excerpted={Boolean(hit)}
      onClose={onClose}
      onSpeak={speak}
      onPin={() => {
        void toggleSentPin(look.pid, look.sid, look.sentence)
      }}
      onCard={() => {
        void toggleCardAt(look.sid, look.word)
      }}
      onExcerpt={() => {
        void toggleExcerptAt(look.pid, look.sid)
      }}
    />
  )
}

function _wordSaved(detail: ArtDetail, look: WordLook): boolean {
  if (look.info?.cardId) {
    return true
  }
  const card = findCardMark(detail.cards, look.sid)
  const lemma = look.info?.lemma.toLowerCase() ?? look.word.toLowerCase()
  return Boolean(card?.lemmas.includes(lemma))
}
