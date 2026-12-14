import type { ReactElement } from 'react'
import { BookOpen, Layers } from 'lucide-react'
import { dueTime } from '@/domain/format'

export interface ReviewDoneProps {
  readonly nextDueAt: number | null
  readonly now: number
}

export interface ReviewEmptyProps {
  readonly onRead: () => void
}

// 今日复习完成：闭合圆环勾描边动效 + 下一张到期时间数据
export function ReviewDone({ nextDueAt, now }: ReviewDoneProps): ReactElement {
  return (
    <div className="review-state" data-state="done">
      <svg className="review-ring" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <circle cx={20} cy={20} r={18} stroke="currentColor" strokeWidth={1.5} opacity={0.14} />
        <circle
          className="review-arc"
          cx={20}
          cy={20}
          r={18}
          stroke="currentColor"
          strokeWidth={1.5}
          pathLength={100}
        />
        <path
          className="review-check"
          d="m13.5 20.5 4.3 4.3 8.8-9.2"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
        />
      </svg>
      {nextDueAt !== null ? (
        <time className="review-due">{dueTime(nextDueAt, now)}</time>
      ) : null}
    </div>
  )
}

// 从未制卡：半透明 64px 卡片叠层字形 + 阅读圆形跳转按钮
export function ReviewEmpty({ onRead }: ReviewEmptyProps): ReactElement {
  return (
    <div className="review-state" data-state="empty">
      <Layers className="review-empty-ico" size={64} strokeWidth={1.35} aria-hidden="true" />
      <button
        type="button"
        className="review-read-btn pop"
        aria-label="Reading"
        onClick={onRead}
      >
        <BookOpen size={20} strokeWidth={1.75} />
      </button>
    </div>
  )
}
