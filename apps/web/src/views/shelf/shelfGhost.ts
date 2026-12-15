const LIFT_MS = 200
const DROP_MS = 280
const FLIP_MS = 420
const ZOOM_MS = 640
const DROP_TOP_OFF = 56
const HALF = 2
const BOOK_ATTR = 'data-book-id'
const ART_ATTR = 'data-art-id'
const TAB_ATTR = 'tabindex'
const LEAF_SEL = '.book-leaf'
const GHOST_CLS = 'story-ghost'
const CLONE_CLS = 'cover-flight'
const REDUCED_MQ = '(prefers-reduced-motion: reduce)'
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const FILL_FWD = 'forwards' as const
const NONE_TF = 'none'
const TILT_TF = 'rotate(-3deg) scale(1.02)'
const PX_UNIT = 'px'

const LIFT_FRAMES: Keyframe[] = [
  { transform: 'scale(1)' },
  { transform: 'scale(1.02) rotate(-3deg)' },
]

const LEAF_FRAMES: Keyframe[] = [
  { transform: 'rotateY(-8deg)' },
  { transform: 'rotateY(-112deg)' },
]

export interface GhostBox {
  readonly ghost: HTMLElement
  readonly offX: number
  readonly offY: number
}

export function spawnStoryGhost(el: HTMLElement, ptrX: number, ptrY: number): GhostBox {
  const rect = el.getBoundingClientRect()
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.inert = true
  ghost.removeAttribute(ART_ATTR)
  ghost.removeAttribute(TAB_ATTR)
  ghost.classList.add(GHOST_CLS)
  _pinRect(ghost, rect)
  document.body.append(ghost)
  if (!_isReduced()) {
    ghost.animate(LIFT_FRAMES, { duration: LIFT_MS, easing: EASE_OUT, fill: FILL_FWD })
  }
  return {
    ghost,
    offX: ptrX - rect.left,
    offY: ptrY - rect.top,
  }
}

export function moveStoryGhost(ghost: HTMLElement, left: number, top: number): void {
  ghost.style.left = `${String(left)}${PX_UNIT}`
  ghost.style.top = `${String(top)}${PX_UNIT}`
}

export function landStoryGhost(ghost: HTMLElement | null, boardId: string | null): void {
  if (!ghost) {
    return
  }
  const cover = boardId ? document.querySelector(`[${BOOK_ATTR}="${CSS.escape(boardId)}"]`) : null
  if (!cover || _isReduced()) {
    ghost.remove()
    return
  }
  const gRect = ghost.getBoundingClientRect()
  const cRect = cover.getBoundingClientRect()
  const dx = cRect.left + cRect.width / HALF - gRect.left - gRect.width / HALF
  const dy = cRect.top + DROP_TOP_OFF - gRect.top - gRect.height / HALF
  ghost.animate(
    [
      { transform: TILT_TF, opacity: 1 },
      { transform: `translate(${String(dx)}px, ${String(dy)}px) rotate(-8deg) scale(.22)`, opacity: 0 },
    ],
    { duration: DROP_MS, easing: EASE_OUT, fill: FILL_FWD },
  ).onfinish = () => {
    ghost.remove()
  }
}

// 点击书封进入工作室：原位复制封面翻开叶片，向视口中心放大淡出
export function flipOpenCover(cover: HTMLElement): void {
  if (_isReduced()) {
    return
  }
  const rect = cover.getBoundingClientRect()
  const clone = cover.cloneNode(true) as HTMLElement
  clone.inert = true
  clone.removeAttribute(BOOK_ATTR)
  clone.removeAttribute(TAB_ATTR)
  clone.classList.add(CLONE_CLS)
  _pinRect(clone, rect)
  document.body.append(clone)
  const leaf = clone.querySelector<HTMLElement>(LEAF_SEL)
  leaf?.animate(LEAF_FRAMES, { duration: FLIP_MS, easing: EASE_OUT, fill: FILL_FWD })
  const dx = window.innerWidth / HALF - rect.left - rect.width / HALF
  const dy = window.innerHeight / HALF - rect.top - rect.height / HALF
  clone.animate(
    [
      { opacity: 1, transform: NONE_TF },
      { opacity: 0, transform: `translate(${String(dx)}px, ${String(dy)}px) scale(3)` },
    ],
    { duration: ZOOM_MS, easing: EASE_OUT, fill: FILL_FWD },
  ).onfinish = () => {
    clone.remove()
  }
}

function _pinRect(el: HTMLElement, rect: DOMRect): void {
  el.style.left = `${String(rect.left)}${PX_UNIT}`
  el.style.top = `${String(rect.top)}${PX_UNIT}`
  el.style.width = `${String(rect.width)}${PX_UNIT}`
  el.style.height = `${String(rect.height)}${PX_UNIT}`
}

function _isReduced(): boolean {
  return window.matchMedia(REDUCED_MQ).matches
}
