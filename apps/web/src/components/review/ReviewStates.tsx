import type { ReactElement } from 'react'
import { Clock, Layers } from 'lucide-react'
import { dueTime } from '@/domain/format'

const MAIN_CIRCLE_D = 'M169 35 C113 7 41 42 30 109 C19 175 69 227 135 224 C196 222 237 160 222 99 Q210 47 153 30'
const PASS_ONE_D = 'M179 39C108 -4 20 48 25 132C30 213 137 270 203 191Q272 86 162 29'
const PASS_TWO_D = 'M187 53C145 12 43 25 27 102C9 212 126 268 201 195'
const SIDE_BRUSH_D = 'M84 36C39 51 15 115 37 161'
const DRY_PASS_D = 'M104 33C-3 73 27 216 127 219Q189 221 210 165M86 24Q147 6 183 40'
const CHECK_D = 'M84 130Q102 141 116 162Q143 123 181 88'

const FLECKS: readonly (readonly [number, number, number])[] = Object.freeze([
  [27, 63, 1.8],
  [38, 57, 3],
  [20, 87, 1.3],
  [32, 46, 1],
  [215, 191, 1.8],
  [201, 209, 1],
  [228, 169, 2],
  [52, 205, 1.4],
  [49, 198, 2.4],
  [43, 206, 1],
  [93, 228, 2.2],
  [107, 237, 1.2],
  [195, 42, 1.5],
])

export interface InkCeremonyProps {
  readonly doneCount: number
  readonly nextDueAt: number | null
  readonly now: number
}

export function InkCeremony({ doneCount, nextDueAt, now }: InkCeremonyProps): ReactElement {
  return (
    <div className="ink-ceremony" role="status">
      <InkSeal />
      <div className="ceremony-row">
        <Layers size={20} strokeWidth={1.7} aria-hidden="true" />
        <b>{doneCount}</b>
        {nextDueAt !== null ? (
          <>
            <i className="ceremony-sep" aria-hidden="true" />
            <Clock size={20} strokeWidth={1.7} aria-hidden="true" />
            <time>{dueTime(nextDueAt, now)}</time>
          </>
        ) : null}
      </div>
    </div>
  )
}

function InkSeal(): ReactElement {
  return (
    <svg className="ink-seal" aria-label="Complete" viewBox="0 0 252 252">
      <defs>
        <filter id="ink-rough" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence baseFrequency=".07" numOctaves={4} result="noise" seed={35} />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale={5}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
      <g className="ink-bleed">
        <path className="ink-stroke" pathLength={100} strokeWidth={8} d={MAIN_CIRCLE_D} />
      </g>
      <g fill="currentColor" className="ink-flecks">
        {FLECKS.map(([cx, cy, rad], idx) => (
          <circle key={idx} cx={cx} cy={cy} r={rad} />
        ))}
      </g>
      <g filter="url(#ink-rough)">
        <path className="ink-stroke" pathLength={100} strokeWidth={8} d={MAIN_CIRCLE_D} />
        <path className="ink-stroke" opacity={0.7} pathLength={100} strokeWidth={3} d={PASS_ONE_D} />
        <path className="ink-stroke" opacity={0.65} pathLength={100} strokeWidth={2} d={PASS_TWO_D} />
        <path className="ink-stroke" opacity={0.64} pathLength={100} strokeWidth={15} d={SIDE_BRUSH_D} />
      </g>
      <path className="ink-stroke" opacity={0.55} pathLength={100} strokeWidth={1.5} d={DRY_PASS_D} />
      <path className="ink-check" pathLength={100} strokeWidth={8} d={CHECK_D} />
    </svg>
  )
}
