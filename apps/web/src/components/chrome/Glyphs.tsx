import type { ReactElement } from 'react'
import { Check, Layers, Network, Plus } from 'lucide-react'

export interface ActGlyphProps {
  readonly done: boolean
  readonly size?: number
}

const BASE_SIZE = 18
const MARK_RATIO = 0.5
const STROKE = 1.75
const MARK_STROKE = 2.5

// 动词图标 = 目的地图标 + 微角标：制卡 = 复习字形 +，摘录 = 脑图字形 +
export function LayersPlus({ done, size = BASE_SIZE }: ActGlyphProps): ReactElement {
  return (
    <span className="glyph" data-done={done || undefined}>
      <Layers size={size} strokeWidth={STROKE} />
      <ActMark done={done} size={size} />
    </span>
  )
}

export function NetworkPlus({ done, size = BASE_SIZE }: ActGlyphProps): ReactElement {
  return (
    <span className="glyph" data-done={done || undefined}>
      <Network size={size} strokeWidth={STROKE} />
      <ActMark done={done} size={size} />
    </span>
  )
}

function ActMark({ done, size = BASE_SIZE }: ActGlyphProps): ReactElement {
  const markSize = Math.round(size * MARK_RATIO)
  if (done) {
    return <Check className="glyph-mark" size={markSize} strokeWidth={MARK_STROKE} />
  }
  return <Plus className="glyph-mark" size={markSize} strokeWidth={MARK_STROKE} />
}
