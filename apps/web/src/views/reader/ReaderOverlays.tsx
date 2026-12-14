import type { ReactElement } from 'react'
import type { ArtDetail } from '@easy-rss/shared'
import { SentRail } from '@/components/reader/SentRail'
import type { RailTarget } from '@/components/reader/SentRail'
import { WordBubble } from '@/components/reader/WordBubble'
import { findCardMark, findExcerpt } from '@/domain/words'
import { toggleSentPin, useReader } from '@/store/reader-store'
import type { WordLook } from '@/store/reader-store'
import { toggleCardAt, toggleExcerptAt } from '@/store/study-actions'
import { speak } from '@/util/speech'

export interface OverlaysProps {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly rail: RailTarget | null
  readonly zoomSrc: string | null
  readonly onHold: (hold: boolean) => void
  readonly onCloseLook: () => void
  readonly onCloseZoom: () => void
}

export function ReaderOverlays({
  detail,
  boardId,
  rail,
  zoomSrc,
  onHold,
  onCloseLook,
  onCloseZoom,
}: OverlaysProps): ReactElement {
  const snap = useReader()
  return (
    <>
      {rail ? <RailLayer detail={detail} boardId={boardId} rail={rail} sentPin={snap.sentPin} onHold={onHold} /> : null}
      {snap.look ? <LookLayer detail={detail} boardId={boardId} look={snap.look} sentPin={snap.sentPin} onClose={onCloseLook} /> : null}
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
  rail,
  sentPin,
  onHold,
}: {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly rail: RailTarget
  readonly sentPin: Readonly<Record<string, string>>
  readonly onHold: (hold: boolean) => void
}): ReactElement {
  return (
    <SentRail
      target={rail}
      pinned={Boolean(sentPin[rail.sid])}
      inCard={Boolean(findCardMark(detail.cards, rail.sid))}
      excerpted={Boolean(findExcerpt(detail.excerpts, rail.pid, rail.sid, boardId))}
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
  look,
  sentPin,
  onClose,
}: {
  readonly detail: ArtDetail
  readonly boardId: string | null
  readonly look: WordLook
  readonly sentPin: Readonly<Record<string, string>>
  readonly onClose: () => void
}): ReactElement {
  return (
    <WordBubble
      word={look.word}
      sentence={look.sentence}
      box={look.box}
      info={look.info}
      loading={look.loading}
      pinned={Boolean(sentPin[look.sid])}
      inCard={_wordSaved(detail, look)}
      excerpted={Boolean(findExcerpt(detail.excerpts, look.pid, look.sid, boardId))}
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
