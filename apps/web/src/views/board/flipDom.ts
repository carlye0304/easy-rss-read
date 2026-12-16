import { clampNum } from '@/domain/tree/viewport'

const NODE_SEL = '[data-node-id]'
const ATTR_NODE = 'data-node-id'
const CLS_INKING = 'is-inking'
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)'
const FLIP_MS = 420
const REDUCED_MS = 120
const RATIO_MIN = 0.65
const RATIO_MAX = 1.4
const HALF = 0.5
const OPACITY_CROSS = 0.3
const OPACITY_MOVE = 0.85
const OPACITY_RED = 0.56
const ENTER_X = -12
const ENTER_Y = -5
const ENTER_SCALE = 0.88
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const FILL_BACK = 'backwards'
const TRANS_NONE = 'none'

export function isReducedMotion(): boolean {
  if (typeof window === 'undefined') {
    return true
  }
  try {
    return window.matchMedia(REDUCE_QUERY).matches
  } catch {
    return true
  }
}

export function readNodeRects(world: HTMLElement | null): Map<string, DOMRect> {
  const map = new Map<string, DOMRect>()
  if (!world) {
    return map
  }
  for (const el of world.querySelectorAll<HTMLElement>(NODE_SEL)) {
    const id = el.getAttribute(ATTR_NODE)
    if (id) {
      map.set(id, el.getBoundingClientRect())
    }
  }
  return map
}

export function findDomNode(world: HTMLElement | null, nodeId: string): HTMLElement | null {
  if (!world) {
    return null
  }
  for (const el of world.querySelectorAll<HTMLElement>(NODE_SEL)) {
    if (el.getAttribute(ATTR_NODE) === nodeId) {
      return el
    }
  }
  return null
}

export function runWorldFlip(
  world: HTMLElement,
  oldRects: ReadonlyMap<string, DOMRect>,
  scale: number,
  viewSwitched: boolean,
): void {
  const reduced = isReducedMotion()
  for (const el of world.querySelectorAll<HTMLElement>(NODE_SEL)) {
    const id = el.getAttribute(ATTR_NODE)
    const prev = id ? oldRects.get(id) : undefined
    if (prev) {
      _animMoved(el, prev, scale, viewSwitched, reduced)
    } else if (id) {
      _animEntered(world, el, id, reduced)
    }
  }
}

function _animMoved(
  el: HTMLElement,
  prev: DOMRect,
  scale: number,
  viewSwitched: boolean,
  reduced: boolean,
): void {
  const cur = el.getBoundingClientRect()
  if (cur.width <= 0) {
    return
  }
  const dx = (prev.left + prev.width * HALF - cur.left - cur.width * HALF) / scale
  const dy = (prev.top + prev.height * HALF - cur.top - cur.height * HALF) / scale
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !viewSwitched) {
    return
  }
  if (reduced) {
    _safeAnimate(el, [{ opacity: OPACITY_RED }, { opacity: 1 }], REDUCED_MS)
    return
  }
  const ratio = clampNum(prev.width / cur.width, RATIO_MIN, RATIO_MAX)
  const startOpacity = viewSwitched ? OPACITY_CROSS : OPACITY_MOVE
  _safeAnimate(
    el,
    [
      {
        transform: `translate(${String(dx)}px, ${String(dy)}px) scale(${String(ratio)})`,
        opacity: startOpacity,
      },
      { transform: TRANS_NONE, opacity: 1 },
    ],
    FLIP_MS,
  )
}

function _animEntered(world: HTMLElement, el: HTMLElement, id: string, reduced: boolean): void {
  if (reduced) {
    _safeAnimate(el, [{ opacity: OPACITY_RED }, { opacity: 1 }], REDUCED_MS)
    return
  }
  _safeAnimate(
    el,
    [
      {
        opacity: 0,
        transform: `translate(${String(ENTER_X)}px, ${String(ENTER_Y)}px) scale(${String(ENTER_SCALE)})`,
      },
      { opacity: 1, transform: TRANS_NONE },
    ],
    FLIP_MS,
  )
  for (const path of world.querySelectorAll<SVGPathElement>(`[data-edge="${CSS.escape(id)}"]`)) {
    path.classList.add(CLS_INKING)
  }
}

function _safeAnimate(el: HTMLElement, frames: Keyframe[], duration: number): void {
  try {
    el.animate(frames, { duration, easing: EASE_OUT, fill: FILL_BACK })
  } catch {
    // 测试环境下 Element.animate 可能未实现
  }
}
