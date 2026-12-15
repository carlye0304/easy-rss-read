import type { ReactElement } from 'react'
import { plateSlot } from '@/domain/shelf'

const ORBIT_STEPS: readonly number[] = Array.from({ length: 22 }, (_, idx) => idx)
const ORBIT_DEG = 8.18
const STAR_D = 'M0-5Q0 0 4 0 0 0 0 5 0 0-4 0 0 0 0-5'
const STARS: readonly (readonly [number, number])[] = Object.freeze([
  [13, 35],
  [132, 60],
  [123, 14],
  [20, 88],
])

const RIDGE_STEPS: readonly number[] = Array.from({ length: 18 }, (_, idx) => idx)
const CLOUD_STEPS: readonly number[] = Array.from({ length: 6 }, (_, idx) => idx)
const ARCH_LEFT: readonly number[] = Array.from({ length: 11 }, (_, idx) => idx)
const ARCH_RIGHT: readonly number[] = Array.from({ length: 10 }, (_, idx) => idx)

const STEM_D = 'M31 101Q66 41 115 8M50 71Q59 48 49 12M53 69Q96 68 124 51'
const LEAF_D = 'M0 0Q-12-12 0-25Q11-13 0 0ZM0 0v-23M0-6l-4-6m4 2 4-6M0-13l-3-5'
const LEAVES: readonly (readonly [number, number, number])[] = Object.freeze([
  [47, 76, -40],
  [53, 64, -7],
  [57, 55, -58],
  [64, 52, 52],
  [73, 44, -8],
  [81, 35, 78],
  [91, 28, 5],
  [100, 21, 68],
  [105, 17, 40],
  [73, 66, 147],
  [86, 64, 57],
  [99, 61, 125],
  [111, 56, 71],
  [46, 80, 111],
  [54, 47, -45],
  [53, 35, 28],
  [52, 26, -33],
])

const SLOT_RIDGE = 1
const SLOT_ARCH = 2
const SLOT_LEAF = 3

const RIDGE_Y0 = 70
const RIDGE_DY = 1.44
const RIDGE_C1Y = 50
const RIDGE_C1S = 2
const RIDGE_M1Y = 26
const RIDGE_M1S = 3.6
const RIDGE_C2Y = 42
const RIDGE_C2S = 3.18
const RIDGE_M2Y = 58
const RIDGE_M2S = 1.95
const RIDGE_C3Y = 47
const RIDGE_C3S = 2.5
const RIDGE_M3Y = 40
const RIDGE_M3S = 3
const RIDGE_EY = 66
const RIDGE_ES = 1.67
const CLOUD_X0 = 20
const CLOUD_DX = 4
const CLOUD_Y0 = 17
const CLOUD_DY = 2.5
const CLOUD_W0 = 27
const CLOUD_DW = 3

const ARCH_LX0 = 13
const ARCH_RX0 = 54
const ARCH_STEP = 3
const ARCH_R0 = 39
const ARCH_RY0 = 34
const ARCH_W0 = 78
const ARCH_DW = 6

export interface CoverPlateProps {
  readonly index: number
}

export function CoverPlate({ index }: CoverPlateProps): ReactElement {
  const slot = plateSlot(index)
  return (
    <svg
      aria-hidden="true"
      className="book-plate"
      viewBox="0 0 148 102"
      fill="none"
      stroke="currentColor"
      strokeWidth={0.85}
      strokeLinecap="round"
    >
      {slot === 0 ? <AstrolabeFoil /> : null}
      {slot === SLOT_RIDGE ? <RidgeFoil /> : null}
      {slot === SLOT_ARCH ? <ArchFoil /> : null}
      {slot === SLOT_LEAF ? <SprigFoil /> : null}
    </svg>
  )
}

function AstrolabeFoil(): ReactElement {
  return (
    <>
      {ORBIT_STEPS.map((idx) => (
        <ellipse
          key={idx}
          cx={74}
          cy={49}
          rx={52}
          ry={20}
          transform={`rotate(${String(idx * ORBIT_DEG)} 74 49)`}
        />
      ))}
      <circle cx={74} cy={49} r={7} fill="currentColor" />
      <circle cx={74} cy={49} r={13} strokeDasharray="1 3" />
      {STARS.map(([posX, posY], idx) => (
        <path
          key={idx}
          transform={`translate(${String(posX)} ${String(posY)})`}
          fill="currentColor"
          d={STAR_D}
        />
      ))}
    </>
  )
}

function RidgeFoil(): ReactElement {
  return (
    <>
      <circle cx={93} cy={23} r={14} fill="currentColor" />
      {RIDGE_STEPS.map((idx) => (
        <path key={idx} d={_ridgePath(idx)} />
      ))}
      {CLOUD_STEPS.map((idx) => (
        <path key={idx} d={_cloudPath(idx)} />
      ))}
    </>
  )
}

function ArchFoil(): ReactElement {
  return (
    <>
      {ARCH_LEFT.map((idx) => (
        <path key={idx} d={_leftArchPath(idx)} />
      ))}
      {ARCH_RIGHT.map((idx) => (
        <path key={idx} d={_rightArchPath(idx)} />
      ))}
      <circle cx={114} cy={14} r={10} fill="currentColor" />
      <path d="M5 93h138" />
    </>
  )
}

function SprigFoil(): ReactElement {
  return (
    <>
      <path d={STEM_D} />
      {LEAVES.map(([posX, posY, deg], idx) => (
        <g
          key={idx}
          transform={`translate(${String(posX)} ${String(posY)}) rotate(${String(deg)})`}
        >
          <path d={LEAF_D} />
        </g>
      ))}
    </>
  )
}

function _ridgePath(idx: number): string {
  const y0 = RIDGE_Y0 + idx * RIDGE_DY
  const c1 = RIDGE_C1Y + idx * RIDGE_C1S
  const m1 = RIDGE_M1Y + idx * RIDGE_M1S
  const c2 = RIDGE_C2Y + idx * RIDGE_C2S
  const m2 = RIDGE_M2Y + idx * RIDGE_M2S
  const c3 = RIDGE_C3Y + idx * RIDGE_C3S
  const m3 = RIDGE_M3Y + idx * RIDGE_M3S
  const endY = RIDGE_EY + idx * RIDGE_ES
  return `M9 ${String(y0)}Q26 ${String(c1)} 45 ${String(m1)}Q68 ${String(c2)} 82 ${String(m2)} Q106 ${String(c3)} 118 ${String(m3)}L139 ${String(endY)}`
}

function _cloudPath(idx: number): string {
  const posX = CLOUD_X0 + idx * CLOUD_DX
  const posY = CLOUD_Y0 - idx * CLOUD_DY
  const width = CLOUD_W0 - idx * CLOUD_DW
  return `M${String(posX)} ${String(posY)}h${String(width)}`
}

function _leftArchPath(idx: number): string {
  const posX = ARCH_LX0 + idx * ARCH_STEP
  const rad = ARCH_R0 - idx * ARCH_STEP
  const span = ARCH_W0 - ARCH_DW * idx
  return `M${String(posX)} 93V52a${String(rad)} ${String(rad)} 0 0 1 ${String(span)} 0v41`
}

function _rightArchPath(idx: number): string {
  const posX = ARCH_RX0 + idx * ARCH_STEP
  const rx = ARCH_R0 - idx * ARCH_STEP
  const ry = ARCH_RY0 - idx * ARCH_STEP
  const span = ARCH_W0 - ARCH_DW * idx
  return `M${String(posX)} 93V65a${String(rx)} ${String(ry)} 0 0 1 ${String(span)} 0v28`
}
