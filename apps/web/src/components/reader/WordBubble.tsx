import { useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactElement } from 'react'
import { Languages, Volume2 } from 'lucide-react'
import type { LookupRes } from '@easy-rss/shared'
import { LayersPlus, NetworkPlus } from '@/components/chrome/Glyphs'
import { IconBtn } from '@/components/chrome/IconBtn'

export interface WordBox {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly bottom: number
}

export interface WordBubbleProps {
  readonly word: string
  readonly sentence: string
  readonly box: WordBox
  readonly info: LookupRes | null
  readonly loading: boolean
  readonly pinned: boolean
  readonly inCard: boolean
  readonly excerpted: boolean
  readonly onClose: () => void
  readonly onSpeak: (text: string) => void
  readonly onPin: () => void
  readonly onCard: () => void
  readonly onExcerpt: () => void
}

const POP_WIDTH = 340
const HALF = 0.5
const EDGE_PAD = 16
const FLIP_TOP = 248
const GAP_Y = 12
const TIP_MIN = 24
const CLOSE_DY = 48
const MOBILE_MAX = 767
const ARROW = '←'
const PROP_TIP = '--tip'

export function WordBubble(props: WordBubbleProps): ReactElement {
  const layout = _placeBubble(props.box, props.onClose)
  const drag = useSheetDismiss(props.onClose)
  const style: CSSProperties = drag.dy > 0
    ? { ...layout.style, transform: `translateY(${String(drag.dy)}px)` }
    : layout.style

  return (
    <div
      className="word-bubble pop"
      role="dialog"
      aria-label="Word lookup"
      data-below={layout.below || undefined}
      style={style}
      onClick={(ev) => { ev.stopPropagation() }}
    >
      <button
        type="button"
        className="sheet-grab"
        aria-label="Close lookup"
        onPointerDown={drag.onDown}
        onPointerMove={drag.onMove}
        onPointerUp={drag.onEnd}
        onPointerCancel={drag.onCancel}
        onClick={props.onClose}
      >
        <span className="sheet-pill" aria-hidden="true" />
      </button>
      <BubbleTop word={props.word} info={props.info} onSpeak={props.onSpeak} />
      <BubbleBody info={props.info} loading={props.loading} />
      <BubbleActions
        pinned={props.pinned}
        inCard={props.inCard}
        excerpted={props.excerpted}
        onSpeak={() => { props.onSpeak(props.word) }}
        onPin={props.onPin}
        onCard={props.onCard}
        onExcerpt={props.onExcerpt}
      />
    </div>
  )
}

interface SheetDrag {
  readonly dy: number
  readonly onDown: (ev: PointerEvent<HTMLButtonElement>) => void
  readonly onMove: (ev: PointerEvent<HTMLButtonElement>) => void
  readonly onEnd: () => void
  readonly onCancel: () => void
}

function useSheetDismiss(onClose: () => void): SheetDrag {
  const [dy, setDy] = useState(0)
  const startYRef = useRef<number | null>(null)
  const onDown = (ev: PointerEvent<HTMLButtonElement>): void => {
    if (window.innerWidth > MOBILE_MAX) {
      return
    }
    startYRef.current = ev.clientY
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      // 合成事件缺少活动指针时静默跳过
    }
  }
  const onMove = (ev: PointerEvent<HTMLButtonElement>): void => {
    if (startYRef.current === null) {
      return
    }
    setDy(Math.max(0, Math.round(ev.clientY - startYRef.current)))
  }
  const onEnd = (): void => {
    startYRef.current = null
    if (dy >= CLOSE_DY) {
      setDy(0)
      onClose()
      return
    }
    setDy(0)
  }
  const onCancel = (): void => {
    startYRef.current = null
    setDy(0)
  }
  return {
    dy,
    onDown,
    onMove,
    onEnd,
    onCancel,
  }
}

function BubbleTop({
  word,
  info,
  onSpeak,
}: {
  readonly word: string
  readonly info: LookupRes | null
  readonly onSpeak: (text: string) => void
}): ReactElement {
  const lemma = info?.lemma ?? ''
  const showLemma = Boolean(lemma) && lemma.toLowerCase() !== word.toLowerCase()
  return (
    <>
      <div className="look-head">
        <strong className="look-term" data-content="word">{word}</strong>
        {showLemma ? (
          <span className="look-lemma" data-content="lemma">{ARROW} {lemma}</span>
        ) : null}
        {info?.pos ? <span className="look-pos" data-content="pos">{info.pos}</span> : null}
      </div>
      {info?.ipa ? (
        <button
          type="button"
          className="look-ipa"
          aria-label="Pronounce word"
          onClick={() => { onSpeak(word) }}
        >
          <span data-content="ipa">{info.ipa}</span>
        </button>
      ) : null}
    </>
  )
}

function BubbleBody({
  info,
  loading,
}: {
  readonly info: LookupRes | null
  readonly loading: boolean
}): ReactElement {
  if (!info && loading) {
    return (
      <div className="look-skel" aria-hidden="true">
        <span className="trans-skel-line" />
        <span className="trans-skel-line short" />
      </div>
    )
  }
  return (
    <>
      {info?.meaning ? (
        <p className="look-def" lang="zh-Hans" data-content="meaning">{info.meaning}</p>
      ) : null}
      {info?.sentTrans ? (
        <p className="look-sent" lang="zh-Hans" data-content="trans">{info.sentTrans}</p>
      ) : null}
    </>
  )
}

interface ActionsProps {
  readonly pinned: boolean
  readonly inCard: boolean
  readonly excerpted: boolean
  readonly onSpeak: () => void
  readonly onPin: () => void
  readonly onCard: () => void
  readonly onExcerpt: () => void
}

function BubbleActions(props: ActionsProps): ReactElement {
  return (
    <div className="look-actions">
      <IconBtn label="Pronounce" keycap="P" onPress={props.onSpeak}>
        <Volume2 size={18} strokeWidth={1.75} />
      </IconBtn>
      <IconBtn label="Translate sentence" keycap="⇧T" pressed={props.pinned} onPress={props.onPin}>
        <Languages size={18} strokeWidth={1.75} />
      </IconBtn>
      <IconBtn label="Sentence card" keycap="S" pressed={props.inCard} onPress={props.onCard}>
        <LayersPlus done={props.inCard} size={18} />
      </IconBtn>
      <IconBtn
        label="Excerpt to board"
        keycap="M"
        pressed={props.excerpted}
        className="act-excerpt"
        onPress={props.onExcerpt}
      >
        <NetworkPlus done={props.excerpted} size={18} />
      </IconBtn>
    </div>
  )
}

interface Placed {
  readonly below: boolean
  readonly style: CSSProperties
}

function _placeBubble(box: WordBox, _onClose: () => void): Placed {
  const viewW = window.innerWidth
  const anchorX = box.left + box.width * HALF
  const maxLeft = Math.max(EDGE_PAD, viewW - POP_WIDTH - EDGE_PAD)
  const left = Math.min(maxLeft, Math.max(EDGE_PAD, anchorX - POP_WIDTH * HALF))
  const tip = Math.min(POP_WIDTH - TIP_MIN, Math.max(TIP_MIN, anchorX - left))
  const below = box.top < FLIP_TOP
  const style: CSSProperties & Record<string, string> = {
    left: `${String(Math.round(left))}px`,
    [PROP_TIP]: `${String(Math.round(tip))}px`,
  }
  if (below) {
    style.top = `${String(Math.round(box.bottom + GAP_Y))}px`
  } else {
    style.bottom = `${String(Math.round(window.innerHeight - box.top + GAP_Y))}px`
  }
  return { below, style }
}
