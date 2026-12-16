import type { ReactElement } from 'react'
import { Check, Layers, Network, Plus, Settings } from 'lucide-react'

export interface ActGlyphProps {
  readonly done: boolean
  readonly size?: number
}

interface SunRay {
  readonly angle: number
  readonly len: number
}

const BASE_SIZE = 18
const MARK_RATIO = 0.5
const STROKE = 1.75
const MARK_STROKE = 2.5
const RAY_COUNT = 13
const RAY_STEP = 13
const RAY_BASE = -78
const RAY_MOD = 2
const RAY_SHORT = 5
const RAY_LONG = 9
const GRIP_ROWS: readonly number[] = Object.freeze([5, 12, 19])

const RAYS: readonly SunRay[] = Array.from({ length: RAY_COUNT }, (_, idx): SunRay => ({
  angle: idx * RAY_STEP + RAY_BASE,
  len: idx % RAY_MOD === 1 ? RAY_SHORT : RAY_LONG,
}))

// 日出书页品牌徽标（46×46）
export function BrandMark(): ReactElement {
  return (
    <svg
      className="brand"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      aria-hidden="true"
    >
      {RAYS.map((ray) => (
        <path
          key={ray.angle}
          transform={`rotate(${String(ray.angle)} 24 25)`}
          d={`M24 18v-${String(ray.len)}`}
        />
      ))}
      <path d="M4 23q11 0 20 10 9-10 20-10M4 29q12 0 20 8 8-8 20-8M4 35q11 0 20 6 9-6 20-6" />
    </svg>
  )
}

export function GearGlyph(): ReactElement {
  return <Settings size={BASE_SIZE} strokeWidth={STROKE} aria-hidden="true" />
}

// 路径绘制的 Aa 字形（零文本节点）
export function TypeGlyph(): ReactElement {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 19 7 4l6 15M3 14h8m4-4q6-3 6 2v7m0-6c-10 0-7 10 0 4m0 1q0 1 2 .5" />
    </svg>
  )
}

// 分栏中缝六点拖拽图形
export function GripGlyph(): ReactElement {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <g fill="currentColor">
        {GRIP_ROWS.map((cy) => (
          <g key={cy}>
            <circle cx={9} cy={cy} r={1.65} />
            <circle cx={15} cy={cy} r={1.65} />
          </g>
        ))}
      </g>
    </svg>
  )
}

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
