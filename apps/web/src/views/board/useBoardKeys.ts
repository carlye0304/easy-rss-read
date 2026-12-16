import { useCallback, useEffect } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import type { MapNode } from '@easy-rss/shared'
import { LAYER_DIR } from '@/domain/board'
import type { LayerDir } from '@/domain/board'
import { SHEET_VIEW } from '@/domain/route'
import type { SheetView } from '@/domain/route'
import { TOPIC_PLACE } from '@/domain/tree/batch'
import type { TopicPlace } from '@/domain/tree/batch'
import { TREE_ACT } from '@/domain/tree/moves'
import type { TreeAct } from '@/domain/tree/moves'
import { findDomNode } from '@/views/board/flipDom'

export interface KeysIn {
  readonly sheetRef: RefObject<HTMLElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly nodes: readonly MapNode[]
  readonly selectedIds: readonly string[]
  readonly multi: boolean
  readonly focusId: string | null
  readonly view: SheetView
  readonly dragging: boolean
  readonly hasPopup: boolean
  readonly captureFlip: () => void
  readonly cancelDrag: () => void
  readonly closePopup: () => void
  readonly onClearSel: () => void
  readonly onFocusBranch: (nodeId: string | null) => void
  readonly onGroup: () => void
  readonly onMerge: () => void
  readonly onStep: (nodeId: string, act: TreeAct) => void
  readonly onOpenCreator: (place: TopicPlace, refId: string | null) => void
  readonly onFold: (nodeId: string) => void
  readonly onSelect: (nodeId: string, additive: boolean) => void
  readonly onRemove: (fallbackId: string | null) => void
  readonly onLayer: (nodeId: string, dir: LayerDir) => void
}

const KEY_ESC = 'Escape'
const KEY_TAB = 'Tab'
const KEY_ENTER = 'Enter'
const KEY_UP = 'ArrowUp'
const KEY_DOWN = 'ArrowDown'
const KEY_SPACE = ' '
const KEY_DEL = 'Delete'
const KEY_BACK = 'Backspace'
const KEY_LBRACK = '['
const KEY_RBRACK = ']'
const KEY_F_LOW = 'f'
const KEY_F_UP = 'F'
const KEY_G_LOW = 'g'
const KEY_G_UP = 'G'
const KEY_M_LOW = 'm'
const KEY_M_UP = 'M'
const EV_KEY = 'keydown'
const INPUT_SEL = 'input,textarea,select,[contenteditable="true"]'
const NODE_SEL = '[data-node-id]'
const ATTR_NODE = 'data-node-id'
const BTN_SEL = 'button'
const MULTI_SEL = '[data-act="multi"]'
const MIN_PAIR = 2

export function useBoardKeys(input: KeysIn): (ev: ReactKeyboardEvent<HTMLElement>) => void {
  useEffect(() => {
    const onWinKey = (ev: KeyboardEvent): void => {
      _winKey(ev, input)
    }
    window.addEventListener(EV_KEY, onWinKey)
    return () => { window.removeEventListener(EV_KEY, onWinKey) }
  }, [input])

  return useCallback(
    (ev: ReactKeyboardEvent<HTMLElement>): void => {
      _dispatchKey(ev, input)
    },
    [input],
  )
}

function _winKey(ev: KeyboardEvent, ctx: KeysIn): void {
  if (ctx.hasPopup || ctx.selectedIds.length === 0 || _isInputTarget(ev.target)) {
    return
  }
  if (ev.key === KEY_DEL || ev.key === KEY_BACK) {
    ev.preventDefault()
    ctx.captureFlip()
    ctx.onRemove(null)
    return
  }
  _layerKey(ev, ctx)
}

function _layerKey(ev: KeyboardEvent, ctx: KeysIn): void {
  const singleId = ctx.selectedIds.length === 1 ? ctx.selectedIds[0] : undefined
  if (!singleId || ev.altKey || ev.metaKey || ev.ctrlKey) {
    return
  }
  if (ev.key === KEY_RBRACK) {
    ev.preventDefault()
    ctx.onLayer(singleId, ev.shiftKey ? LAYER_DIR.FRONT : LAYER_DIR.UP)
    return
  }
  if (ev.key === KEY_LBRACK) {
    ev.preventDefault()
    ctx.onLayer(singleId, ev.shiftKey ? LAYER_DIR.BACK : LAYER_DIR.DOWN)
  }
}

function _isInputTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INPUT_SEL))
}

function _dispatchKey(ev: ReactKeyboardEvent<HTMLElement>, ctx: KeysIn): void {
  const target = ev.target instanceof HTMLElement ? ev.target : null
  if (ev.key === KEY_ESC) {
    _handleEsc(ev, target, ctx)
    return
  }
  if (!target || target.matches(INPUT_SEL) || _batchKeys(ev, ctx)) {
    return
  }
  const nodeId = _treeItemTarget(target)
  if (nodeId) {
    _handleNodeKey(ev, target, nodeId, ctx)
  }
}

function _treeItemTarget(target: HTMLElement): string | null {
  if (target.closest(BTN_SEL)) {
    return null
  }
  return target.closest<HTMLElement>(NODE_SEL)?.getAttribute(ATTR_NODE) ?? null
}

function _handleEsc(
  ev: ReactKeyboardEvent<HTMLElement>,
  target: HTMLElement | null,
  ctx: KeysIn,
): void {
  if (_escTransient(ev, ctx)) {
    return
  }
  _focusToolbar(target, ctx.sheetRef.current)
  if (ctx.selectedIds.length > 0 || ctx.multi) {
    ev.preventDefault()
    ctx.onClearSel()
    return
  }
  if (!ctx.focusId) {
    return
  }
  ev.preventDefault()
  const cur = ctx.nodes.find((item) => item.id === ctx.focusId)
  ctx.captureFlip()
  ctx.onFocusBranch(cur?.parentId ?? null)
}

function _focusToolbar(target: HTMLElement | null, sheet: HTMLElement | null): void {
  if (target?.closest(NODE_SEL)) {
    sheet?.querySelector<HTMLElement>(MULTI_SEL)?.focus({ preventScroll: true })
  }
}

function _escTransient(ev: ReactKeyboardEvent<HTMLElement>, ctx: KeysIn): boolean {
  if (ctx.dragging) {
    ev.preventDefault()
    ctx.cancelDrag()
    return true
  }
  if (!ctx.hasPopup) {
    return false
  }
  ev.preventDefault()
  ctx.closePopup()
  return true
}

function _batchKeys(ev: ReactKeyboardEvent<HTMLElement>, ctx: KeysIn): boolean {
  const plainMod = !ev.metaKey && !ev.ctrlKey && !ev.altKey
  if (ctx.selectedIds.length < MIN_PAIR || !plainMod) {
    return false
  }
  if (ev.key === KEY_G_LOW || ev.key === KEY_G_UP) {
    ev.preventDefault()
    ctx.captureFlip()
    ctx.onGroup()
    return true
  }
  if (ev.key !== KEY_M_UP || !ev.shiftKey) {
    return false
  }
  ev.preventDefault()
  ctx.captureFlip()
  ctx.onMerge()
  return true
}

function _handleNodeKey(
  ev: ReactKeyboardEvent<HTMLElement>,
  target: HTMLElement,
  nodeId: string,
  ctx: KeysIn,
): void {
  const k = ev.key
  if (k === KEY_TAB) {
    _tabKey(ev, nodeId, ctx)
    return
  }
  if (k === KEY_ENTER) {
    ev.preventDefault()
    const place = ev.metaKey || ev.ctrlKey ? TOPIC_PLACE.CHILD : TOPIC_PLACE.SIBLING
    ctx.onOpenCreator(place, nodeId)
    return
  }
  if (k === KEY_UP || k === KEY_DOWN) {
    _upDownKey(ev, target, nodeId, ctx)
    return
  }
  _miscNodeKey(ev, nodeId, ctx)
}

function _tabKey(ev: ReactKeyboardEvent<HTMLElement>, nodeId: string, ctx: KeysIn): void {
  if (ev.ctrlKey || ev.altKey) {
    return
  }
  ev.preventDefault()
  _stepAndFocus(nodeId, ev.shiftKey ? TREE_ACT.OUTDENT : TREE_ACT.INDENT, ctx)
}

function _upDownKey(
  ev: ReactKeyboardEvent<HTMLElement>,
  target: HTMLElement,
  nodeId: string,
  ctx: KeysIn,
): void {
  ev.preventDefault()
  const nodeEl = target.closest<HTMLElement>(NODE_SEL)
  if (nodeEl) {
    _arrowMove(ev.altKey, nodeEl, nodeId, ev.key === KEY_UP ? -1 : 1, ctx)
  }
}

function _miscNodeKey(
  ev: ReactKeyboardEvent<HTMLElement>,
  nodeId: string,
  ctx: KeysIn,
): void {
  const k = ev.key
  if (k === KEY_SPACE && ctx.view !== SHEET_VIEW.MAP) {
    ev.preventDefault()
    ctx.captureFlip()
    ctx.onFold(nodeId)
    return
  }
  if (k === KEY_F_LOW || k === KEY_F_UP) {
    ev.preventDefault()
    ctx.captureFlip()
    ctx.onFocusBranch(nodeId)
    return
  }
  if (k === KEY_DEL || k === KEY_BACK) {
    ev.preventDefault()
    ctx.captureFlip()
    ctx.onRemove(nodeId)
    return
  }
  if (k === KEY_M_LOW || k === KEY_M_UP) {
    ev.preventDefault()
    ctx.onSelect(nodeId, ev.shiftKey)
  }
}

function _arrowMove(
  altKey: boolean,
  nodeEl: HTMLElement,
  nodeId: string,
  dir: -1 | 1,
  ctx: KeysIn,
): void {
  if (altKey) {
    _stepAndFocus(nodeId, dir < 0 ? TREE_ACT.UP : TREE_ACT.DOWN, ctx)
    return
  }
  const world = ctx.worldRef.current
  if (!world) {
    return
  }
  const items = [...world.querySelectorAll<HTMLElement>(NODE_SEL)]
  const idx = items.indexOf(nodeEl)
  const next = idx >= 0 ? items[idx + dir] : undefined
  next?.focus()
}

function _stepAndFocus(nodeId: string, act: TreeAct, ctx: KeysIn): void {
  ctx.captureFlip()
  ctx.onStep(nodeId, act)
  requestAnimationFrame(() => {
    findDomNode(ctx.worldRef.current, nodeId)?.focus({ preventScroll: true })
  })
}
