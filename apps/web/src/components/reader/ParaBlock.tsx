import type { ReactElement } from 'react'
import { PARA_KIND } from '@easy-rss/shared'
import type { CardMark, ExcerptMark, Para, ParaTrans, WordMark } from '@easy-rss/shared'
import type { RailTarget } from '@/components/reader/SentRail'
import { SentenceSpan } from '@/components/reader/SentenceSpan'
import type { WordTap } from '@/components/reader/SentenceSpan'
import { findSentHit } from '@/domain/studio/split'
import type { HitIndex } from '@/domain/studio/split'
import { estLines, findCardMark } from '@/domain/words'

export interface ParaBlockProps {
  readonly para: Para
  readonly boardId: string | null
  readonly hits: HitIndex
  readonly marks: ReadonlyMap<string, WordMark>
  readonly cards: readonly CardMark[]
  readonly excerpts: readonly ExcerptMark[]
  readonly trans: ParaTrans | undefined
  readonly sentPin: Readonly<Record<string, string>>
  readonly bilingual: boolean
  readonly phraseChunk?: boolean
  readonly scopeSid: string | null
  readonly activeWord: string | null
  readonly hoverSid: string | null
  readonly focusSid: string | null
  readonly pulseSid: string | null
  readonly sweepSid: string | null
  readonly focusPara?: boolean
  readonly focusTag?: string
  readonly onHover: (target: RailTarget | null) => void
  readonly onWord: (tap: WordTap) => void
  readonly onLocate: (nodeId: string) => void
  readonly onUnpin: (pid: string, sid: string, text: string) => void
  readonly onCard: (sid: string) => void
  readonly onExcerpt: (pid: string, sid: string) => void
  readonly onZoomImg: (src: string) => void
}

export function ParaBlock(props: ParaBlockProps): ReactElement {
  const { para } = props
  if (para.kind === PARA_KIND.CODE) {
    return (
      <pre className="code-block" data-pid={para.pid}>
        <code data-content="code">{para.text}</code>
      </pre>
    )
  }
  if (para.kind === PARA_KIND.IMAGE) {
    return <ImagePara para={para} onZoom={props.onZoomImg} />
  }
  return (
    <div
      className="para-group"
      data-pid={para.pid}
      data-kind={para.kind}
      data-focus={props.focusPara || undefined}
      data-key={Boolean(props.focusTag) || undefined}
    >
      {props.focusTag ? <span className="para-margin-tag" data-content="tutor">{props.focusTag}</span> : null}
      <ProseTag kind={para.kind}>
        <SentenceList {...props} />
      </ProseTag>
      {props.bilingual ? <TransRow text={para.text} trans={props.trans} /> : null}
    </div>
  )
}

function ProseTag({
  kind,
  children,
}: {
  readonly kind: Para['kind']
  readonly children: ReactElement
}): ReactElement {
  if (kind === PARA_KIND.TITLE || kind === PARA_KIND.SUBTITLE) {
    return <h2 className="subhead" data-content="heading">{children}</h2>
  }
  if (kind === PARA_KIND.QUOTE) {
    return <blockquote className="quote-block" data-content="prose">{children}</blockquote>
  }
  if (kind === PARA_KIND.ITEM) {
    return <div className="list-item" data-content="prose">{children}</div>
  }
  return <p className="prose-para" data-content="prose">{children}</p>
}

function SentenceList(props: ParaBlockProps): ReactElement {
  const sents = props.para.sents.length > 0
    ? props.para.sents
    : [{ sid: `${props.para.pid}-s0`, text: props.para.text }]
  return (
    <>
      {sents.map((sent) => {
        const hit = findSentHit(props.hits, props.excerpts, props.boardId, {
          pid: props.para.pid,
          sid: sent.sid,
        })
        const card = findCardMark(props.cards, sent.sid)
        return (
          <SentenceSpan
            key={sent.sid}
            pid={props.para.pid}
            sent={sent}
            marks={props.marks}
            activeWord={props.activeWord}
            inScope={props.scopeSid === sent.sid}
            hovered={props.hoverSid === sent.sid}
            focused={props.focusSid === sent.sid}
            pulsing={props.pulseSid === sent.sid}
            sweeping={props.sweepSid === sent.sid}
            inCard={Boolean(card)}
            nodeId={hit?.nodeId ?? null}
            boardColor={hit?.color ?? null}
            pinned={props.sentPin[sent.sid]}
            phraseChunk={props.phraseChunk}
            onHover={props.onHover}
            onWord={props.onWord}
            onLocate={props.onLocate}
            onUnpin={props.onUnpin}
            onCard={props.onCard}
            onExcerpt={props.onExcerpt}
          />
        )
      })}
    </>
  )
}

function ImagePara({
  para,
  onZoom,
}: {
  readonly para: Para
  readonly onZoom: (src: string) => void
}): ReactElement | null {
  if (!para.src) {
    return null
  }
  const src = para.src
  return (
    <figure className="img-block" data-pid={para.pid}>
      <img
        src={src}
        alt={para.text}
        loading="lazy"
        onClick={() => {
          onZoom(src)
        }}
      />
      {para.text ? <figcaption data-content="caption">{para.text}</figcaption> : null}
    </figure>
  )
}

const CJK_RE = /[\u4e00-\u9fff]/g
const LATIN_RE = /[A-Za-z]/g
const CJK_WEIGHT = 3

function TransRow({
  text,
  trans,
}: {
  readonly text: string
  readonly trans: ParaTrans | undefined
}): ReactElement | null {
  if (_isPrimarilyCjk(text)) {
    return null
  }
  if (trans) {
    const clean = trans.trans.trim()
    if (!clean || clean === text.trim()) {
      return null
    }
    return (
      <p className="para-trans" lang="zh-Hans" data-content="trans">
        {clean}
      </p>
    )
  }
  const count = estLines(text)
  return (
    <div className="trans-skel" aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <span key={idx} className="trans-skel-line" />
      ))}
    </div>
  )
}

function _isPrimarilyCjk(text: string): boolean {
  const cjk = text.match(CJK_RE)?.length ?? 0
  if (cjk === 0) {
    return false
  }
  const latin = text.match(LATIN_RE)?.length ?? 0
  return cjk * CJK_WEIGHT >= latin
}
