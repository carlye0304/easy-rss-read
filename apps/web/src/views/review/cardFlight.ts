import type { SrsGrade } from '@easy-rss/shared'
import { GRADE_FLY } from '@/domain/review'

const FLY_MS = 420
const PROMOTE_MS = 380
const TAB_ATTR = 'tabindex'
const FLY_CLS = 'index-flight'
const REDUCED_MQ = '(prefers-reduced-motion: reduce)'
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const FILL_FWD = 'forwards' as const
const FILL_BACK = 'backwards' as const
const NONE_TF = 'none'
const PX_UNIT = 'px'

const STACK_FRAMES: Keyframe[] = [
  { transform: 'translateY(10px) scale(.96)' },
  { transform: 'translateY(-2px) scale(1.005)', offset: 0.72 },
  { transform: 'none' },
]

export function flyOutCard(cardEl: HTMLElement | null, grade: SrsGrade): void {
  if (!cardEl || _isReduced()) {
    return
  }
  const rect = cardEl.getBoundingClientRect()
  const clone = cardEl.cloneNode(true) as HTMLElement
  clone.inert = true
  clone.removeAttribute(TAB_ATTR)
  clone.classList.add(FLY_CLS)
  clone.style.left = `${String(rect.left)}${PX_UNIT}`
  clone.style.top = `${String(rect.top)}${PX_UNIT}`
  clone.style.width = `${String(rect.width)}${PX_UNIT}`
  clone.style.height = `${String(rect.height)}${PX_UNIT}`
  clone.style.transform = NONE_TF
  document.body.append(clone)
  const vec = GRADE_FLY[grade]
  clone.animate(
    [
      { transform: NONE_TF, opacity: 1 },
      {
        transform: `translate(${String(vec.xPct)}%, ${String(vec.yPct)}%) rotate(${String(vec.deg)}deg)`,
        opacity: 0,
      },
    ],
    { duration: FLY_MS, easing: EASE_OUT, fill: FILL_FWD },
  ).onfinish = () => {
    clone.remove()
  }
}

export function promoteStack(stackEl: HTMLElement | null): void {
  if (!stackEl || _isReduced()) {
    return
  }
  stackEl.animate(STACK_FRAMES, {
    duration: PROMOTE_MS,
    easing: EASE_OUT,
    fill: FILL_BACK,
  })
}

function _isReduced(): boolean {
  return window.matchMedia(REDUCED_MQ).matches
}
