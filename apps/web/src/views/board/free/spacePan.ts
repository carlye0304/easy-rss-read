import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

const CODE_SPACE = 'Space'
const EV_DOWN = 'keydown'
const EV_UP = 'keyup'
const EV_BLUR = 'blur'
const ATTR_SPACE = 'space'
const FLAG_ON = '1'
const INPUT_SEL = 'input,textarea,select,[contenteditable="true"]'

// 监听空格按住状态：画布模式下按住 Space + 左键拖动平移画布，编辑输入框时自动放行
export function useSpaceHold(
  active: boolean,
  canvasRef: RefObject<HTMLDivElement | null>,
): RefObject<boolean> {
  const heldRef = useRef(false)

  useEffect(() => {
    const clear = (): void => _setSpace(false, heldRef, canvasRef.current)
    if (!active) {
      clear()
      return undefined
    }
    const onDown = (ev: KeyboardEvent): void => {
      if (ev.code !== CODE_SPACE || ev.metaKey || ev.ctrlKey || ev.altKey || _isInput(ev.target)) {
        return
      }
      ev.preventDefault()
      _setSpace(true, heldRef, canvasRef.current)
    }
    const onUp = (ev: KeyboardEvent): void => {
      if (ev.code === CODE_SPACE) {
        clear()
      }
    }
    window.addEventListener(EV_DOWN, onDown)
    window.addEventListener(EV_UP, onUp)
    window.addEventListener(EV_BLUR, clear)
    return () => {
      clear()
      window.removeEventListener(EV_DOWN, onDown)
      window.removeEventListener(EV_UP, onUp)
      window.removeEventListener(EV_BLUR, clear)
    }
  }, [active, canvasRef])

  return heldRef
}

function _setSpace(on: boolean, heldRef: { current: boolean }, el: HTMLDivElement | null): void {
  if (heldRef.current === on) {
    return
  }
  heldRef.current = on
  if (!el) {
    return
  }
  if (on) {
    el.dataset[ATTR_SPACE] = FLAG_ON
  } else {
    delete el.dataset[ATTR_SPACE]
  }
}

function _isInput(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INPUT_SEL))
}
