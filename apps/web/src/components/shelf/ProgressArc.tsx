import type { ReactElement } from 'react'

const FULL_PCT = 100
const BASE_CLS = 'prog-arc'
const DRAIN_CLS = 'prog-drain'
const SPACE = ' '

export interface ProgressArcProps {
  readonly pct: number
  readonly drain?: boolean
  readonly className?: string
}

export function ProgressArc({ pct, drain = false, className }: ProgressArcProps): ReactElement {
  const safe = Math.max(0, Math.min(FULL_PCT, pct))
  const offset = drain ? undefined : FULL_PCT - safe
  const cls = [BASE_CLS, drain ? DRAIN_CLS : '', className ?? ''].filter(Boolean).join(SPACE)

  return (
    <svg
      viewBox="0 0 24 24"
      className={cls}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
    >
      <circle cx={12} cy={12} r={10} opacity={0.24} />
      <circle
        className="prog-fill"
        cx={12}
        cy={12}
        r={10}
        pathLength={100}
        strokeLinecap="round"
        strokeDasharray={100}
        strokeDashoffset={offset}
      />
    </svg>
  )
}
