import type { ReactElement } from 'react'
import { ArrowRight, Bookmark, Check, Sparkles } from 'lucide-react'
import type { StudyStep } from '@easy-rss/shared'

export interface ArticleGuideTopProps {
  readonly step: StudyStep
  readonly onJumpPid: (pid: string) => void
}

export interface ArticleGuideEndProps {
  readonly nextStep: StudyStep | null
  readonly busy: boolean
  readonly onCompleteNext: () => void
  readonly onFindMore: () => void
}

const STROKE = 1.7
const FOCUS_PREFIX = '本篇重点'
const NEXT_BTN = '读完了，看下一篇'
const MORE_BTN = '读完了，再找一篇延伸'

// 嵌在文章标题正下方的极轻重点带：只关心当前这一篇重点看哪儿
export function ArticleGuideTop({ step, onJumpPid }: ArticleGuideTopProps): ReactElement | null {
  if (step.focus.length === 0) {
    return null
  }
  return (
    <div className="art-guide" data-content="tutor" aria-label="Reading focus">
      <span className="art-guide-tag">{FOCUS_PREFIX}</span>
      {step.focus.map((item) => (
        <button
          key={item.pid}
          type="button"
          className="art-guide-chip"
          title={item.tip}
          onClick={() => { onJumpPid(item.pid) }}
        >
          <Bookmark size={11} strokeWidth={STROKE} aria-hidden="true" />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  )
}

// 文末极简接力：读完当下这篇顺手点一下，自动记入底层记忆并平滑推进下一篇
export function ArticleGuideEnd({
  nextStep,
  busy,
  onCompleteNext,
  onFindMore,
}: ArticleGuideEndProps): ReactElement {
  return (
    <div className="art-relay" data-content="tutor" aria-label="Next reading">
      {nextStep ? (
        <button type="button" className="art-relay-go" disabled={busy} onClick={onCompleteNext}>
          <Check size={15} strokeWidth={2} aria-hidden="true" />
          <span>{NEXT_BTN}</span>
          <ArrowRight size={15} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" className="art-relay-go" disabled={busy} onClick={onFindMore}>
          <Sparkles size={15} strokeWidth={STROKE} aria-hidden="true" />
          <span>{MORE_BTN}</span>
        </button>
      )}
    </div>
  )
}
