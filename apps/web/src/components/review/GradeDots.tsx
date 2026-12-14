import type { ReactElement } from 'react'
import type { GradeNext, SrsGrade } from '@easy-rss/shared'
import { GRADE_LIST } from '@/domain/review'

export interface GradeDotsProps {
  readonly visible: boolean
  readonly next: GradeNext
  readonly active: SrsGrade | null
  readonly disabled: boolean
  readonly onGrade: (grade: SrsGrade) => void
}

// 四枚评分色点：上方显示下次间隔数据，Good 带默认外环，零文字按钮
export function GradeDots({
  visible,
  next,
  active,
  disabled,
  onGrade,
}: GradeDotsProps): ReactElement {
  return (
    <div className="review-rates" role="group" aria-label="Grade" hidden={!visible}>
      {GRADE_LIST.map((item) => (
        <button
          key={item.grade}
          type="button"
          className="review-rate"
          data-grade={item.grade}
          data-default={item.primary || undefined}
          data-active={active === item.grade || undefined}
          aria-label={item.label}
          title={`${item.label}  ${item.keycap}`}
          disabled={disabled}
          onClick={() => onGrade(item.grade)}
        >
          <span className="review-span">{next[item.grade]}</span>
          <span className="review-rate-dot" aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
