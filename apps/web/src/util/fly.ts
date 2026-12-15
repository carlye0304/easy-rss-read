const FRAME_COUNT = 21
const LAST_INDEX = FRAME_COUNT - 1
const ARC_CAP = 100
const HALF = 0.5
const ARC_FACTOR = 4
const SHRINK_FACTOR = 0.82
const TILT_START = -6
const TILT_SPAN = 12
const FLY_MS = 420
const SCALE_DIGITS = 3
const FLY_EASE = 'cubic-bezier(.35, 0, .35, 1)'
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)'
const TAG_DIV = 'div'
const CLS_CARD = 'flight'
const CLS_DOT = 'flight dot'
const ATTR_HIDDEN = 'aria-hidden'
const VAL_TRUE = 'true'
const PROP_FLY = '--fly'

export const FLY_KIND = Object.freeze({
  CARD: 'card',
  DOT: 'dot',
} as const)

export type FlyKind = (typeof FLY_KIND)[keyof typeof FLY_KIND]

export interface FlyInput {
  readonly from: Element | null
  readonly to: Element | null
  readonly color: string
  readonly kind?: FlyKind
  readonly onDone?: () => void
}

export interface SentFlyIn {
  readonly sid: string
  readonly toSel: string
  readonly fallbackSel?: string
  readonly color: string
  readonly kind?: FlyKind
  readonly onDone?: () => void
}

// 抛物线飞行微粒 / 迷你纸卡（spec §5）：减弱动效模式下跳过飞行直接完成
export function flyBetween(input: FlyInput): void {
  const pair = _measurePair(input.from, input.to)
  if (_prefersReduced() || !pair) {
    input.onDone?.()
    return
  }
  const ghost = _spawnGhost(input.color, input.kind)
  try {
    const anim = ghost.animate(_sampleArc(pair.from, pair.to), {
      duration: FLY_MS,
      easing: FLY_EASE,
    })
    anim.onfinish = () => {
      ghost.remove()
      input.onDone?.()
    }
    anim.oncancel = () => {
      ghost.remove()
    }
  } catch {
    ghost.remove()
    input.onDone?.()
  }
}

// 从阅读器句子元素飞向目标选择器（找不到具体节点时退到画板容器）
export function flyFromSent(input: SentFlyIn): void {
  if (typeof document === 'undefined') {
    input.onDone?.()
    return
  }
  const from = document.querySelector(`[data-sid="${CSS.escape(input.sid)}"]`)
  const to = document.querySelector(input.toSel)
    ?? (input.fallbackSel ? document.querySelector(input.fallbackSel) : null)
  flyBetween({
    from,
    to,
    color: input.color,
    kind: input.kind,
    onDone: input.onDone,
  })
}

function _measurePair(
  from: Element | null,
  to: Element | null,
): { readonly from: DOMRect; readonly to: DOMRect } | null {
  if (!from || !to) {
    return null
  }
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if ((a.width === 0 && a.height === 0) || (b.width === 0 && b.height === 0)) {
    return null
  }
  return { from: a, to: b }
}

function _spawnGhost(color: string, kind: FlyKind | undefined): HTMLDivElement {
  const ghost = document.createElement(TAG_DIV)
  ghost.className = kind === FLY_KIND.DOT ? CLS_DOT : CLS_CARD
  ghost.setAttribute(ATTR_HIDDEN, VAL_TRUE)
  ghost.style.setProperty(PROP_FLY, color)
  document.body.append(ghost)
  return ghost
}

function _sampleArc(from: DOMRect, to: DOMRect): Keyframe[] {
  const x0 = from.left + from.width * HALF
  const y0 = from.top + from.height * HALF
  const dx = to.left + to.width * HALF - x0
  const dy = to.top + to.height * HALF - y0
  const lift = Math.min(ARC_CAP, Math.max(0, y0 * HALF))
  return Array.from({ length: FRAME_COUNT }, (_, idx): Keyframe => {
    const t = idx / LAST_INDEX
    const x = x0 + t * dx
    const y = y0 + t * dy - ARC_FACTOR * t * (1 - t) * lift
    const rot = TILT_START + TILT_SPAN * t
    const scale = 1 - SHRINK_FACTOR * t * t
    return {
      transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(SCALE_DIGITS)})`,
    }
  })
}

function _prefersReduced(): boolean {
  if (typeof window === 'undefined') {
    return true
  }
  try {
    return window.matchMedia(REDUCE_QUERY).matches
  } catch {
    return true
  }
}
