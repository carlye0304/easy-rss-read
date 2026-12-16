import { useMemo, useRef } from 'react'
import type { MouseEvent, ReactElement } from 'react'
import type { Sentence, WordMark } from '@easy-rss/shared'
import { LayersPlus, NetworkPlus } from '@/components/chrome/Glyphs'
import { SWIPE_COMMIT, SWIPE_SHOW, useSentSwipe } from '@/components/reader/useSentSwipe'
import { boardWash } from '@/domain/theme'
import { splitWords, wordClass } from '@/domain/words'

export interface WordTap {
  readonly word: string
  readonly sid: string
  readonly pid: string
  readonly sentence: string
  readonly top: number
  readonly left: number
  readonly width: number
  readonly bottom: number
}

export interface SentenceSpanProps {
  readonly pid: string
  readonly sent: Sentence
  readonly marks: ReadonlyMap<string, WordMark>
  readonly activeWord: string | null
  readonly inScope: boolean
  readonly hovered: boolean
  readonly focused: boolean
  readonly pulsing: boolean
  readonly sweeping: boolean
  readonly inCard: boolean
  readonly nodeId: string | null
  readonly boardColor: string | null
  readonly pinned: string | undefined
  readonly phraseChunk?: boolean
  readonly onSentHover: (sid: string | null) => void
  readonly onWordHover: (tap: WordTap | null) => void
  readonly onLocate: (nodeId: string) => void
  readonly onUnpin: (pid: string, sid: string, text: string) => void
  readonly onCard: (sid: string) => void
  readonly onExcerpt: (pid: string, sid: string) => void
}

const PROP_HL = '--hl'
const DIR_RIGHT = 'right'
const DIR_LEFT = 'left'
const SPACE = ' '

export function SentenceSpan(props: SentenceSpanProps): ReactElement {
  const { phraseChunk = true } = props
  const pieces = useMemo(() => splitWords(props.sent.text, phraseChunk), [props.sent.text, phraseChunk])
  const spanRef = useRef<HTMLSpanElement | null>(null)
  const swipe = useSentSwipe({
    pid: props.pid,
    sid: props.sent.sid,
    onCard: props.onCard,
    onExcerpt: props.onExcerpt,
  })
  const attrs = _sentFlags(props, swipe.dx)

  return (
    <span
      ref={spanRef}
      data-sid={props.sent.sid}
      className="sentence"
      {...attrs}
      style={_sentStyle(props.boardColor, swipe.dx)}
      onMouseEnter={() => { props.onSentHover(props.sent.sid) }}
      onClick={(ev) => { _onSpanTap(ev, props, swipe.swipedRef) }}
      onPointerDown={swipe.onDown}
      onPointerMove={swipe.onMove}
      onPointerUp={swipe.onEnd}
      onPointerCancel={swipe.onCancel}
    >
      <SentInner props={props} pieces={pieces} dx={swipe.dx} />
    </span>
  )
}

function _sentFlags(props: SentenceSpanProps, dx: number): Record<string, true | undefined> {
  return {
    'data-scope': props.inScope || undefined,
    'data-hover': props.hovered || props.focused || undefined,
    'data-focus': props.focused || undefined,
    'data-pulse': props.pulsing || undefined,
    'data-sweep': props.sweeping || undefined,
    'data-card': props.inCard || undefined,
    'data-excerpt': Boolean(props.boardColor) || undefined,
    'data-swiping': dx !== 0 || undefined,
  }
}

function SentInner({
  props,
  pieces,
  dx,
}: {
  readonly props: SentenceSpanProps
  readonly pieces: ReturnType<typeof splitWords>
  readonly dx: number
}): ReactElement {
  return (
    <>
      {Math.abs(dx) >= SWIPE_SHOW ? (
        <SwipeBadge dx={dx} inCard={props.inCard} excerpted={Boolean(props.boardColor)} />
      ) : null}
      {pieces.map((piece, idx) => (
        <PieceNode
          key={idx}
          text={piece.text}
          lower={piece.lower}
          phrase={Boolean(piece.phrase)}
          marks={props.marks}
          active={props.inScope && piece.lower === props.activeWord}
          onEnter={(ev, raw) => { _hoverWord(ev, raw, props) }}
          onLeave={() => { props.onWordHover(null) }}
        />
      ))}
      {props.pinned ? (
        <span
          className="pin-trans"
          lang="zh-Hans"
          data-content="trans"
          onClick={(ev) => {
            ev.stopPropagation()
            props.onUnpin(props.pid, props.sent.sid, props.sent.text)
          }}
        >
          {SPACE}
          {props.pinned}
        </span>
      ) : null}
      {SPACE}
    </>
  )
}

interface PieceProps {
  readonly text: string
  readonly lower: string | null
  readonly phrase: boolean
  readonly marks: ReadonlyMap<string, WordMark>
  readonly active: boolean
  readonly onEnter: (ev: MouseEvent<HTMLSpanElement>, word: string) => void
  readonly onLeave: () => void
}

function PieceNode({ text, lower, phrase, marks, active, onEnter, onLeave }: PieceProps): ReactElement {
  if (!lower) {
    return <>{text}</>
  }
  const state = wordClass(marks.get(lower)?.state)
  return (
    <span
      className="word"
      data-word={lower}
      data-phrase={phrase || undefined}
      data-state={state || undefined}
      data-active={active || undefined}
      onMouseEnter={(ev) => { onEnter(ev, text) }}
      onMouseLeave={onLeave}
    >
      {text}
    </span>
  )
}

function SwipeBadge({
  dx,
  inCard,
  excerpted,
}: {
  readonly dx: number
  readonly inCard: boolean
  readonly excerpted: boolean
}): ReactElement {
  const ready = Math.abs(dx) >= SWIPE_COMMIT
  return (
    <span
      className="sent-swipe"
      data-dir={dx > 0 ? DIR_RIGHT : DIR_LEFT}
      data-ready={ready || undefined}
      aria-hidden="true"
    >
      {dx > 0 ? <LayersPlus done={inCard} size={18} /> : <NetworkPlus done={excerpted} size={18} />}
    </span>
  )
}

function _onSpanTap(
  ev: MouseEvent<HTMLSpanElement>,
  props: SentenceSpanProps,
  swipedRef: { current: boolean },
): void {
  if (swipedRef.current) {
    swipedRef.current = false
    return
  }
  if (!props.nodeId || _hasSelection()) {
    return
  }
  ev.stopPropagation()
  props.onLocate(props.nodeId)
}

function _sentStyle(
  boardColor: string | null,
  dx: number,
): Record<string, string> | undefined {
  if (!boardColor && dx === 0) {
    return undefined
  }
  const style: Record<string, string> = {}
  if (boardColor) {
    style[PROP_HL] = boardWash(boardColor)
  }
  if (dx !== 0) {
    style.left = `${String(Math.round(dx))}px`
  }
  return style
}

function _hasSelection(): boolean {
  return Boolean(window.getSelection()?.toString().trim())
}

function _hoverWord(
  ev: MouseEvent<HTMLSpanElement>,
  word: string,
  props: SentenceSpanProps,
): void {
  const rect = ev.currentTarget.getBoundingClientRect()
  props.onWordHover({
    word,
    sid: props.sent.sid,
    pid: props.pid,
    sentence: props.sent.text,
    top: rect.top,
    left: rect.left,
    width: rect.width,
    bottom: rect.bottom,
  })
}
