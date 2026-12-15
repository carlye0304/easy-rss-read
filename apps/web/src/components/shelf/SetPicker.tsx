import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { Check, Plus } from 'lucide-react'
import type { Board } from '@easy-rss/shared'
import { boardCloth } from '@/domain/theme'

const EDGE_X = 10
const EDGE_Y = 8
const GAP_Y = 6
const FLIP_PAD = 12
const HALF = 2
const EVT_DOWN = 'pointerdown'
const EVT_KEY = 'keydown'
const KEY_ESC = 'Escape'

export interface SetPickerProps {
  readonly anchor: HTMLElement
  readonly boards: readonly Board[]
  readonly boundIds: ReadonlySet<string>
  readonly onPick: (boardId: string) => void
  readonly onNew: () => void
  readonly onClose: (restoreFocus: boolean) => void
}

interface PopPos {
  readonly left: number
  readonly top: number
}

export function SetPicker(props: SetPickerProps): ReactElement {
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<PopPos>({ left: EDGE_X, top: EDGE_Y })

  useLayoutEffect(() => {
    const el = popRef.current
    if (!el) {
      return
    }
    setPos(_calcPos(props.anchor.getBoundingClientRect(), el.offsetWidth, el.offsetHeight))
  }, [props.anchor, props.boards.length])

  useDismiss(popRef, props.anchor, props.onClose)

  return createPortal(
    <div
      ref={popRef}
      className="shelf-pop shelf-picker"
      role="dialog"
      aria-label="Study sets"
      style={{ left: pos.left, top: pos.top }}
    >
      <PickerRows
        boards={props.boards}
        boundIds={props.boundIds}
        onPick={props.onPick}
        onNew={props.onNew}
      />
    </div>,
    document.body,
  )
}

function PickerRows({
  boards,
  boundIds,
  onPick,
  onNew,
}: {
  readonly boards: readonly Board[]
  readonly boundIds: ReadonlySet<string>
  readonly onPick: (boardId: string) => void
  readonly onNew: () => void
}): ReactElement {
  return (
    <>
      {boards.map((board) => {
        const bound = boundIds.has(board.id)
        return (
          <button
            key={board.id}
            type="button"
            aria-pressed={bound}
            onClick={() => {
              onPick(board.id)
            }}
          >
            <i
              className="shelf-dot"
              style={{ '--c': boardCloth(board.color).cloth } as CSSProperties}
              aria-hidden="true"
            />
            <span data-content>{board.name}</span>
            {bound ? <Check size={17} strokeWidth={2.1} className="picker-mark" aria-hidden="true" /> : null}
          </button>
        )
      })}
      <button
        type="button"
        aria-label="New study set"
        title="New study set"
        onClick={onNew}
      >
        <Plus size={19} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </>
  )
}

function useDismiss(
  popRef: React.RefObject<HTMLDivElement | null>,
  anchor: HTMLElement,
  onClose: (restoreFocus: boolean) => void,
): void {
  useEffect(() => {
    const onDown = (ev: globalThis.PointerEvent): void => {
      const target = ev.target as Node | null
      if (!target || popRef.current?.contains(target) || anchor.contains(target)) {
        return
      }
      onClose(false)
    }
    const onKey = (ev: globalThis.KeyboardEvent): void => {
      if (ev.key !== KEY_ESC) {
        return
      }
      ev.preventDefault()
      ev.stopPropagation()
      onClose(true)
    }
    window.addEventListener(EVT_DOWN, onDown)
    window.addEventListener(EVT_KEY, onKey, true)
    return () => {
      window.removeEventListener(EVT_DOWN, onDown)
      window.removeEventListener(EVT_KEY, onKey, true)
    }
  }, [anchor, onClose, popRef])
}

function _calcPos(rect: DOMRect, width: number, height: number): PopPos {
  const maxLeft = Math.max(EDGE_X, window.innerWidth - width - EDGE_X)
  const rawLeft = rect.left + rect.width / HALF - width / HALF
  const left = Math.max(EDGE_X, Math.min(maxLeft, rawLeft))
  const fitsBelow = rect.bottom + height + FLIP_PAD < window.innerHeight
  const rawTop = fitsBelow ? rect.bottom + GAP_Y : rect.top - height - GAP_Y
  const maxTop = Math.max(EDGE_Y, window.innerHeight - height - EDGE_Y)
  const top = Math.max(EDGE_Y, Math.min(maxTop, rawTop))
  return { left: Math.round(left), top: Math.round(top) }
}
