import type { CSSProperties, ReactElement } from 'react'
import type { GradeNext, SrsGrade } from '@easy-rss/shared'
import { GRADE_LIST } from '@/domain/review'

const SPACE = ' '

export interface GradeDotsProps {
  readonly revealed: boolean
  readonly next: GradeNext
  readonly onGrade: (grade: SrsGrade) => void
}

export function GradeDots({ revealed, next, onGrade }: GradeDotsProps): ReactElement {
  return (
    <div
      className="review-ratings"
      role="group"
      aria-label="Grade"
      data-visible={revealed || undefined}
    >
      {GRADE_LIST.map((item, idx) => {
        const span = next[item.grade]
        const label = `${item.label}${SPACE}${span}`
        return (
          <button
            key={item.grade}
            type="button"
            data-primary={item.primary || undefined}
            aria-label={label}
            title={label}
            disabled={!revealed}
            style={{ '--i': idx, '--c': item.tone } as CSSProperties}
            onClick={() => onGrade(item.grade)}
          >
            <i className="rating-dot" aria-hidden="true" />
            <span>{span}</span>
            <kbd>{item.keycap}</kbd>
          </button>
        )
      })}
    </div>
  )
}
