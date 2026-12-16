import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronUp,
  CornerUpLeft,
  Orbit,
  X,
} from 'lucide-react'
import type { StudyStep, TutorBranch, TutorTurn } from '@easy-rss/shared'

export interface CommandPillProps {
  readonly topic: string
  readonly open: boolean
  readonly busy: boolean
  readonly replyOpen: boolean
  readonly latestTurn: TutorTurn | null
  readonly activeStep: StudyStep | null
  readonly activeBr: TutorBranch | null
  readonly actNote: string | null
  readonly hasHistory: boolean
  readonly onOpen: () => void
  readonly onExpand: () => void
  readonly onCloseReply: () => void
  readonly onSend: (text: string) => void
  readonly onFoldBr: (branchId: string) => void
  readonly onPromBr: (branchId: string) => void
  readonly onOpenStep: (articleId: string, pid: string | null) => void
}

const STROKE = 1.7
const INPUT_MAX = 1000
const BR_SEP = '»'

// 极简底浮单行胶囊：默认收起为无文字微光球，呼出后仅呈现单行输入与当轮轻回复，历史按需展开
export function CommandPill(props: CommandPillProps): ReactElement {
  if (!props.open) {
    return (
      <div className="cmd-dock" data-content="tutor">
        {props.actNote ? <div className="cmd-note">{props.actNote}</div> : null}
        <button
          type="button"
          className="cmd-orb"
          data-branch={Boolean(props.activeBr) || undefined}
          aria-label="Open study companion"
          onClick={props.onOpen}
        >
          <Orbit size={18} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <div className="cmd-dock" data-open="true" data-content="tutor">
      {props.actNote ? <div className="cmd-note">{props.actNote}</div> : null}
      {props.replyOpen && props.latestTurn ? (
        <CompactReply
          turn={props.latestTurn}
          step={props.activeStep}
          busy={props.busy}
          onSend={props.onSend}
          onOpenStep={props.onOpenStep}
          onClose={props.onCloseReply}
        />
      ) : null}
      <PillBar
        topic={props.topic}
        busy={props.busy}
        activeBr={props.activeBr}
        hasHistory={props.hasHistory}
        onExpand={props.onExpand}
        onSend={props.onSend}
        onFoldBr={props.onFoldBr}
        onPromBr={props.onPromBr}
      />
    </div>
  )
}

interface PillBarProps {
  readonly topic: string
  readonly busy: boolean
  readonly activeBr: TutorBranch | null
  readonly hasHistory: boolean
  readonly onExpand: () => void
  readonly onSend: (text: string) => void
  readonly onFoldBr: (branchId: string) => void
  readonly onPromBr: (branchId: string) => void
}

function PillBar(props: PillBarProps): ReactElement {
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [props.activeBr?.id])

  const submit = (ev: FormEvent): void => {
    ev.preventDefault()
    const clean = draft.trim()
    if (!clean || props.busy) {
      return
    }
    setDraft('')
    props.onSend(clean)
  }

  return (
    <form className="cmd-pill" data-busy={props.busy || undefined} onSubmit={submit}>
      {props.activeBr ? (
        <BranchTag
          topic={props.topic}
          branch={props.activeBr}
          busy={props.busy}
          onFold={props.onFoldBr}
          onProm={props.onPromBr}
        />
      ) : (
        <span className="cmd-lead" aria-hidden="true">
          <Orbit size={16} strokeWidth={STROKE} />
        </span>
      )}
      <input
        ref={inputRef}
        className="cmd-input"
        data-content="tutor"
        aria-label="Command companion"
        placeholder={props.activeBr ? props.activeBr.title : props.topic}
        maxLength={INPUT_MAX}
        value={draft}
        disabled={props.busy}
        onChange={(ev) => { setDraft(ev.target.value) }}
      />
      <PillActs hasHistory={props.hasHistory} busy={props.busy} canSend={Boolean(draft.trim())} onExpand={props.onExpand} />
    </form>
  )
}

function PillActs({
  hasHistory,
  busy,
  canSend,
  onExpand,
}: {
  readonly hasHistory: boolean
  readonly busy: boolean
  readonly canSend: boolean
  readonly onExpand: () => void
}): ReactElement {
  return (
    <div className="cmd-acts">
      {hasHistory ? (
        <button type="button" className="cmd-icon" aria-label="Expand history" onClick={onExpand}>
          <ChevronUp size={16} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      ) : null}
      <button type="submit" className="cmd-go" aria-label="Send" disabled={busy || !canSend}>
        <ArrowUp size={14} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </div>
  )
}

function BranchTag({
  topic,
  branch,
  busy,
  onFold,
  onProm,
}: {
  readonly topic: string
  readonly branch: TutorBranch
  readonly busy: boolean
  readonly onFold: (branchId: string) => void
  readonly onProm: (branchId: string) => void
}): ReactElement {
  return (
    <div className="cmd-br">
      <span className="cmd-br-root">{topic}</span>
      <span className="br-sep" aria-hidden="true">{BR_SEP}</span>
      <span className="cmd-br-name">{branch.title}</span>
      <button
        type="button"
        className="cmd-br-btn"
        aria-label="Fold branch to main"
        title="Fold branch to main"
        disabled={busy}
        onClick={() => { onFold(branch.id) }}
      >
        <CornerUpLeft size={12} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="cmd-br-btn"
        aria-label="Promote branch to topic"
        title="Promote branch to topic"
        disabled={busy}
        onClick={() => { onProm(branch.id) }}
      >
        <ArrowUpRight size={12} strokeWidth={STROKE} aria-hidden="true" />
      </button>
    </div>
  )
}

function CompactReply({
  turn,
  step,
  busy,
  onSend,
  onOpenStep,
  onClose,
}: {
  readonly turn: TutorTurn
  readonly step: StudyStep | null
  readonly busy: boolean
  readonly onSend: (text: string) => void
  readonly onOpenStep: (articleId: string, pid: string | null) => void
  readonly onClose: () => void
}): ReactElement {
  return (
    <section className="cmd-reply" aria-label="Companion reply">
      <button type="button" className="cmd-reply-x" aria-label="Dismiss reply" onClick={onClose}>
        <X size={13} strokeWidth={STROKE} aria-hidden="true" />
      </button>
      <p className="cmd-reply-txt">{turn.text}</p>
      {turn.chips.length > 0 || step ? (
        <div className="cmd-reply-row">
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
          {step ? (
            <button
              type="button"
              className="cmd-step-go"
              onClick={() => { onOpenStep(step.articleId, step.focus[0]?.pid ?? null) }}
            >
              <span className="ell">{step.title}</span>
              <ArrowRight size={13} strokeWidth={STROKE} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
