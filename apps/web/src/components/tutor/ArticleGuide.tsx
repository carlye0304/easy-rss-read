import type { ReactElement } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import type { StudyStep } from '@easy-rss/shared'

export interface ArticleGuideEndProps {
  readonly nextStep: StudyStep | null
  readonly busy: boolean
  readonly onCompleteNext: () => void
  readonly onFindMore: () => void
}

const STROKE = 1.75
const ICON_SZ = 17

// 文末极简图标接力：零多余提示语，一点平滑推进下一篇或延伸检索
export function ArticleGuideEnd({
  nextStep,
  busy,
  onCompleteNext,
  onFindMore,
}: ArticleGuideEndProps): ReactElement {
  return (
    <div className="art-relay" data-content="tutor" aria-label="Next reading">
      {nextStep ? (
        <button
          type="button"
          className="art-relay-go"
          aria-label="Next article"
          title={nextStep.title}
          disabled={busy}
          onClick={onCompleteNext}
        >
          <ArrowRight size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          className="art-relay-go"
          aria-label="Find next reading"
          disabled={busy}
          onClick={onFindMore}
        >
          <Sparkles size={ICON_SZ} strokeWidth={STROKE} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
