import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { ArrowRight, ArrowUp, ArrowUpRight, Bookmark, ChevronDown, Orbit, SquarePen } from 'lucide-react'
import { BRANCH_STATE } from '@easy-rss/shared'
import type { StudyStep, TutorBranch, TutorTurn } from '@easy-rss/shared'

export interface AgentStreamProps {
  readonly topic: string
  readonly turns: readonly TutorTurn[]
  readonly branches?: readonly TutorBranch[]
  readonly activeBrId?: string | null
  readonly activeStep: StudyStep | null
  readonly busy: boolean
  readonly fullPage: boolean
  readonly onSend: (text: string) => void
  readonly onNewChat: () => void
  readonly onPickBr?: (branchId: string | null) => void
  readonly onJumpBoard?: (boardId: string) => void
  readonly onOpenStep: (articleId: string, pid: string | null) => void
  readonly onClose?: () => void
}

const STROKE = 1.7
const FOCUS_KICKER = '当前推荐阅读'
const READ_BTN = '开始阅读'
const BR_SEP = '»'
const CUR_PAGE = 'page' as const
const CLS_H1 = 'agent-h1'
const CLS_H2 = 'agent-h2'

// DeepSeek Super Agent 范式：单一贯通对话流 + 仅呈现「当前这一篇」焦点卡 + 一键新对话自动延续记忆
export function AgentStream(props: AgentStreamProps): ReactElement {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = scrollRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [props.turns.length, props.activeStep?.id])

  if (props.fullPage) {
    return (
      <section className="agent-page" aria-label="Study companion" data-content="tutor">
        <div className="agent-col">
          <StreamBody props={props} scrollRef={scrollRef} />
        </div>
      </section>
    )
  }
  return (
    <section className="agent-sheet" role="dialog" aria-label="Study companion" data-content="tutor">
      <StreamBody props={props} scrollRef={scrollRef} />
    </section>
  )
}

function StreamBody({
  props,
  scrollRef,
}: {
  readonly props: AgentStreamProps
  readonly scrollRef: { readonly current: HTMLDivElement | null }
}): ReactElement {
  return (
    <>
      <StreamHeader
        topic={props.topic}
        branches={props.branches}
        activeBrId={props.activeBrId ?? null}
        fullPage={props.fullPage}
        busy={props.busy}
        onNewChat={props.onNewChat}
        onPickBr={props.onPickBr}
        onJumpBoard={props.onJumpBoard}
        onClose={props.onClose}
      />
      <div ref={scrollRef} className="agent-scroll">
        {props.turns.map((turn, idx) => (
          <StreamTurn
            key={turn.id}
            turn={turn}
            latest={idx === props.turns.length - 1}
            busy={props.busy}
            onSend={props.onSend}
          />
        ))}
        {props.activeStep ? (
          <ActiveFocusCard step={props.activeStep} onOpen={props.onOpenStep} />
        ) : null}
      </div>
      <StreamComposer topic={props.topic} busy={props.busy} onSend={props.onSend} />
    </>
  )
}

interface HeaderProps {
  readonly topic: string
  readonly branches?: readonly TutorBranch[]
  readonly activeBrId: string | null
  readonly fullPage: boolean
  readonly busy: boolean
  readonly onNewChat: () => void
  readonly onPickBr?: (branchId: string | null) => void
  readonly onJumpBoard?: (boardId: string) => void
  readonly onClose?: () => void
}

function StreamHeader(props: HeaderProps): ReactElement {
  const hasBr = Boolean(props.branches && props.branches.length > 0 && props.onPickBr)
  return (
    <header className="agent-head">
      <div className="agent-title-box">
        <Orbit size={15} strokeWidth={STROKE} className="learn-spark" aria-hidden="true" />
        {hasBr && props.branches && props.onPickBr ? (
          <BranchTrail
            topic={props.topic}
            branches={props.branches}
            activeBrId={props.activeBrId}
            onPick={props.onPickBr}
            onJumpBoard={props.onJumpBoard}
          />
        ) : (
          <strong className={props.fullPage ? CLS_H1 : CLS_H2}>{props.topic}</strong>
        )}
      </div>
      <div className="agent-head-acts">
        <button
          type="button"
          className="island-close"
          aria-label="New chat"
          title="New chat"
          disabled={props.busy}
          onClick={props.onNewChat}
        >
          <SquarePen size={15} strokeWidth={STROKE} aria-hidden="true" />
        </button>
        {props.onClose ? (
          <button type="button" className="island-close" aria-label="Collapse history" onClick={props.onClose}>
            <ChevronDown size={16} strokeWidth={STROKE} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </header>
  )
}

function StreamTurn({
  turn,
  latest,
  busy,
  onSend,
}: {
  readonly turn: TutorTurn
  readonly latest: boolean
  readonly busy: boolean
  readonly onSend: (text: string) => void
}): ReactElement {
  return (
    <div className="agent-turn" data-role={turn.role}>
      <p className="agent-msg">{turn.text}</p>
      {latest && turn.chips.length > 0 ? (
        <div className="agent-chips">
          {turn.chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className="agent-chip"
              disabled={busy}
              onClick={() => { onSend(chip.value) }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function ActiveFocusCard({
  step,
  onOpen,
}: {
  readonly step: StudyStep
  readonly onOpen: (articleId: string, pid: string | null) => void
}): ReactElement {
  return (
    <article className="focus-card" aria-label="Current reading">
      <div className="focus-card-top">
        <span className="focus-kicker">{FOCUS_KICKER}</span>
        <span className="focus-src">{step.feedTitle}</span>
      </div>
      <h3 className="focus-title">{step.title}</h3>
      {step.focus.length > 0 ? (
        <div className="focus-points">
          {step.focus.map((item) => (
            <button
              key={item.pid}
              type="button"
              className="art-guide-chip"
              title={item.tip}
              onClick={() => { onOpen(step.articleId, item.pid) }}
            >
              <Bookmark size={11} strokeWidth={STROKE} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="focus-go"
        onClick={() => { onOpen(step.articleId, null) }}
      >
        <span>{READ_BTN}</span>
        <ArrowRight size={15} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </article>
  )
}

function BranchTrail(props: {
  readonly topic: string
  readonly branches: readonly TutorBranch[]
  readonly activeBrId: string | null
  readonly onPick: (branchId: string | null) => void
  readonly onJumpBoard?: (boardId: string) => void
}): ReactElement {
  return (
    <nav className="br-trail" aria-label="Branches">
      <button
        type="button"
        className="br-crumb"
        aria-current={props.activeBrId === null ? CUR_PAGE : undefined}
        onClick={() => { props.onPick(null) }}
      >
        {props.topic}
      </button>
      {props.branches.map((br) => (
        <span key={br.id} className="br-seg">
          <span className="br-sep" aria-hidden="true">{BR_SEP}</span>
          <button
            type="button"
            className="br-crumb"
            aria-current={props.activeBrId === br.id ? CUR_PAGE : undefined}
            onClick={() => {
              if (br.status === BRANCH_STATE.PROMOTED && br.targetId && props.onJumpBoard) {
                props.onJumpBoard(br.targetId)
                return
              }
              props.onPick(br.id)
            }}
          >
            <span>{br.title}</span>
            {br.status === BRANCH_STATE.PROMOTED ? <ArrowUpRight size={11} strokeWidth={STROKE} aria-hidden="true" /> : null}
          </button>
        </span>
      ))}
    </nav>
  )
}

function StreamComposer({
  topic,
  busy,
  onSend,
}: {
  readonly topic: string
  readonly busy: boolean
  readonly onSend: (text: string) => void
}): ReactElement {
  const [draft, setDraft] = useState('')
  const submit = (ev: FormEvent): void => {
    ev.preventDefault()
    const clean = draft.trim()
    if (!clean || busy) {
      return
    }
    setDraft('')
    onSend(clean)
  }

  return (
    <form className="agent-input" onSubmit={submit}>
      <input
        data-content="tutor"
        aria-label="Message companion"
        placeholder={topic}
        maxLength={1000}
        value={draft}
        disabled={busy}
        onChange={(ev) => { setDraft(ev.target.value) }}
      />
      <button type="submit" className="brief-ask-go" aria-label="Send message" disabled={busy || !draft.trim()}>
        <ArrowUp size={14} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </form>
  )
}
