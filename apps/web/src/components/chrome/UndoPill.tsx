import type { ReactElement } from 'react'
import { Undo2 } from 'lucide-react'

export interface UndoPillProps {
  readonly label: string
  readonly onUndo: () => void
}

const RING_R = 22
const RING_C = 24

// 4 秒纯图标撤销胶囊：外圈描边随时间收缩
export function UndoPill({ label, onUndo }: UndoPillProps): ReactElement {
  return (
    <button type="button" className="undo pop" aria-label={label} onClick={onUndo}>
      <svg className="undo-ring" viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx={RING_C}
          cy={RING_C}
          r={RING_R}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          pathLength={100}
        />
      </svg>
      <Undo2 size={20} strokeWidth={1.75} />
    </button>
  )
}
