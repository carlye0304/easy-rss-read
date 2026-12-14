import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement, RefObject } from 'react'
import { Check, ChevronDown, ListTree, Plus } from 'lucide-react'
import type { Board } from '@easy-rss/shared'
import { IconBtn } from '@/components/chrome/IconBtn'
import { boardLabel } from '@/domain/board'
import { boardInk } from '@/domain/theme'

export interface BoardBarProps {
  readonly board: Board | null
  readonly boards: readonly Board[]
  readonly onSwitch: (boardId: string) => void
  readonly onCreate: () => void
  readonly onRename: (name: string) => void
  readonly onLayout: () => void
  readonly onAddTopic: () => void
}

interface BoardTitleProps {
  readonly board: Board | null
  readonly title: string
  readonly onCloseMenu: () => void
  readonly onRename: (name: string) => void
}

interface BoardMenuProps {
  readonly activeId: string | null
  readonly boards: readonly Board[]
  readonly onPick: (boardId: string) => void
  readonly onCreate: () => void
}

const KEY_ENTER = 'Enter'
const KEY_ESC = 'Escape'
const EV_DOWN = 'pointerdown'
const EV_KEY = 'keydown'
const FALLBACK_COLOR = 'yellow'

export function BoardBar(props: BoardBarProps): ReactElement {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const closeMenu = (): void => setMenuOpen(false)
  useMenuClose(menuRef, menuOpen, closeMenu)

  const color = props.board?.color ?? FALLBACK_COLOR
  const title = props.board ? boardLabel(props.board, props.boards) : ''
  const pickBoard = (id: string): void => {
    setMenuOpen(false)
    props.onSwitch(id)
  }
  const createNew = (): void => {
    setMenuOpen(false)
    props.onCreate()
  }

  return (
    <header className="map-bar">
      <div ref={menuRef} className="map-head">
        <button
          type="button"
          className="map-pick"
          aria-label="Boards"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span className="map-dot" style={{ background: boardInk(color) }} />
          <ChevronDown size={13} strokeWidth={2} />
        </button>
        <BoardTitle board={props.board} title={title} onCloseMenu={closeMenu} onRename={props.onRename} />
        {menuOpen ? (
          <BoardMenu activeId={props.board?.id ?? null} boards={props.boards} onPick={pickBoard} onCreate={createNew} />
        ) : null}
      </div>
      <div className="map-actions">
        <IconBtn label="Auto layout" keycap="⌘L" onPress={props.onLayout}>
          <ListTree size={18} strokeWidth={1.75} />
        </IconBtn>
        <IconBtn label="New topic" onPress={props.onAddTopic}>
          <Plus size={18} strokeWidth={1.75} />
        </IconBtn>
      </div>
    </header>
  )
}

function BoardTitle({ board, title, onCloseMenu, onRename }: BoardTitleProps): ReactElement {
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState('')

  const start = (): void => {
    if (!board) {
      return
    }
    onCloseMenu()
    setDraft(board.name)
    setRenaming(true)
  }

  const commit = (): void => {
    setRenaming(false)
    const next = draft.trim()
    if (board && next !== board.name) {
      onRename(next)
    }
  }

  if (!renaming) {
    return (
      <h2 className="map-title" data-content="" onDoubleClick={start}>
        {title}
      </h2>
    )
  }
  return (
    <input
      type="text"
      className="map-rename"
      aria-label="Board name"
      data-content=""
      value={draft}
      autoFocus
      onChange={(ev) => setDraft(ev.target.value)}
      onBlur={commit}
      onKeyDown={(ev) => _titleKey(ev, commit, () => setRenaming(false))}
    />
  )
}

function BoardMenu({ activeId, boards, onPick, onCreate }: BoardMenuProps): ReactElement {
  return (
    <div className="pop map-menu" role="menu" aria-label="Boards">
      <div className="map-menu-list">
        {boards.map((item) => {
          const active = item.id === activeId
          return (
            <button
              key={item.id}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              className="map-menu-item"
              data-active={active || undefined}
              onClick={() => onPick(item.id)}
            >
              <span className="map-dot" style={{ background: boardInk(item.color) }} />
              <span className="map-menu-name" data-content="">
                {boardLabel(item, boards)}
              </span>
              {item.nodeCount > 0 ? <span className="map-count">{item.nodeCount}</span> : null}
              {active ? <Check size={14} strokeWidth={2.2} /> : null}
            </button>
          )
        })}
      </div>
      <div className="map-menu-foot">
        <button type="button" className="map-menu-add" aria-label="New board" onClick={onCreate}>
          <Plus size={16} strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}

function useMenuClose(
  boxRef: RefObject<HTMLDivElement | null>,
  open: boolean,
  onClose: () => void,
): void {
  useEffect(() => {
    if (!open) {
      return
    }
    const onDown = (ev: PointerEvent): void => {
      const host = boxRef.current
      if (host && ev.target instanceof Node && !host.contains(ev.target)) {
        onClose()
      }
    }
    const onKey = (ev: globalThis.KeyboardEvent): void => {
      if (ev.key === KEY_ESC) {
        onClose()
      }
    }
    document.addEventListener(EV_DOWN, onDown)
    document.addEventListener(EV_KEY, onKey)
    return () => {
      document.removeEventListener(EV_DOWN, onDown)
      document.removeEventListener(EV_KEY, onKey)
    }
  }, [boxRef, open, onClose])
}

function _titleKey(
  ev: KeyboardEvent<HTMLInputElement>,
  onSave: () => void,
  onCancel: () => void,
): void {
  if (ev.key === KEY_ENTER) {
    ev.preventDefault()
    onSave()
  }
  if (ev.key === KEY_ESC) {
    ev.preventDefault()
    onCancel()
  }
}
