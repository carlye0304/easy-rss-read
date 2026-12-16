import { useEffect } from 'react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { NodeShape } from '@easy-rss/shared'
import { CORNER_KIND, DRAW_MODE, inkStore, setDrawMode, setShapeTool } from '@/store/canvas/ink-store'
import type { DrawMode } from '@/store/canvas/ink-store'

const EV_KEY = 'keydown'
const KEY_ESC = 'Escape'
const INPUT_SEL = 'input, textarea, [contenteditable="true"]'
const BOARD_SEL = '.board-sheet'

const SHAPE_KEYS: ReadonlyMap<string, NodeShape> = new Map([
  ['r', NODE_SHAPE.CARD],
  ['o', NODE_SHAPE.PILL],
  ['d', NODE_SHAPE.DIAMOND],
  ['t', NODE_SHAPE.TEXT],
])

const MODE_KEYS: ReadonlyMap<string, DrawMode> = new Map([
  ['v', DRAW_MODE.SELECT],
  ['p', DRAW_MODE.PEN],
  ['h', DRAW_MODE.MARKER],
  ['e', DRAW_MODE.ERASER],
])

// 画布绘图工具快捷键：V 选择、R 矩形、O 椭圆、D 菱形、T 文本、P 钢笔、H 荧光笔、E 橡皮擦、Esc 归位选择
export function useToolKeys(active: boolean): void {
  useEffect(() => {
    if (!active) {
      return undefined
    }
    window.addEventListener(EV_KEY, _handleKey)
    return () => { window.removeEventListener(EV_KEY, _handleKey) }
  }, [active])
}

function _handleKey(ev: KeyboardEvent): void {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || _isTyping(ev.target)) {
    return
  }
  if (ev.key === KEY_ESC) {
    _resetTool()
    return
  }
  if (!_inBoard(ev.target)) {
    return
  }
  _pickTool(ev)
}

function _resetTool(): void {
  const snap = inkStore.get()
  if (snap.shape !== null || snap.mode !== DRAW_MODE.SELECT) {
    setDrawMode(DRAW_MODE.SELECT)
  }
}

function _pickTool(ev: KeyboardEvent): void {
  const lower = ev.key.toLowerCase()
  const shape = SHAPE_KEYS.get(lower)
  if (shape) {
    ev.preventDefault()
    const picked = shape === NODE_SHAPE.CARD && inkStore.get().corner === CORNER_KIND.SHARP
      ? NODE_SHAPE.RECT
      : shape
    setShapeTool(picked)
    return
  }
  const mode = MODE_KEYS.get(lower)
  if (mode) {
    ev.preventDefault()
    setDrawMode(mode)
  }
}

function _isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INPUT_SEL))
}

function _inBoard(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(BOARD_SEL))
}
