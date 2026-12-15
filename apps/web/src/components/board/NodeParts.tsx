import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, KeyboardEvent, ReactElement } from 'react'
import { Anchor, Check, Minus, X } from 'lucide-react'
import type { Anchor as NodeAnchor } from '@easy-rss/shared'
import { EDITOR_TAGS, TAG_NAME, resolveTone, tagVar } from '@/domain/board'
import type { OriginDot, TagTone } from '@/domain/board'

export interface NodeVisual {
  readonly mounted: boolean
  readonly chosen: boolean
  readonly editing: boolean
  readonly dragging: boolean
  readonly nestTarget: boolean
  readonly pulsed: boolean
  readonly shiftY: number
  readonly focusTab: boolean
}

export interface DotStyle extends CSSProperties {
  readonly '--c'?: string
}

export interface OriginDotsProps {
  readonly items: readonly OriginDot[]
  readonly onOpenSrc: (anchor: NodeAnchor) => void
}

export interface MountBadgesProps {
  readonly mounted: boolean
  readonly chosen: boolean
}

export interface CollapsePillProps {
  readonly closed: boolean
  readonly hidden: number
  readonly onFold: () => void
}

export interface EditValues {
  readonly title: string
  readonly note: string
  readonly tagColor: string
}

export interface InlineEditorProps {
  readonly init: EditValues
  readonly onSave: (vals: EditValues) => void
  readonly onCancel: () => void
}

export const LABEL_EXPAND = 'Expand'
export const LABEL_COLLAPSE = 'Collapse'

const CLS_NODE = 'board-node'
const CLS_FRAME_HEAD = 'is-frame-head'
const CLS_LINE = 'is-line'
const CLS_MOUNTED = 'is-mounted'
const CLS_CHOSEN = 'is-chosen'
const CLS_DRAGGING = 'is-dragging'
const CLS_NEST = 'is-nest'
const CLS_PULSE = 'is-pulse'
const CLS_FOLD = 'board-fold'
const CLS_FOLD_CLOSED = 'board-fold is-closed'
const SPACE = ' '
const KEY_ESC = 'Escape'
const KEY_ENTER = 'Enter'
const BADGE_ICON = 15
const FOLD_ICON = 12
const FORM_ICON = 18

export function buildNodeClass(
  state: NodeVisual,
  opts: { readonly line?: boolean; readonly frameHead?: boolean },
): string {
  const list = [CLS_NODE]
  if (opts.line) {
    list.push(CLS_LINE)
  }
  if (opts.frameHead) {
    list.push(CLS_FRAME_HEAD)
  }
  if (state.mounted) {
    list.push(CLS_MOUNTED)
  }
  if (state.chosen) {
    list.push(CLS_CHOSEN)
  }
  if (state.dragging) {
    list.push(CLS_DRAGGING)
  }
  if (state.nestTarget) {
    list.push(CLS_NEST)
  }
  if (state.pulsed) {
    list.push(CLS_PULSE)
  }
  return list.join(SPACE)
}

export function OriginDots({ items, onOpenSrc }: OriginDotsProps): ReactElement | null {
  if (items.length === 0) {
    return null
  }
  return (
    <div className="board-origins">
      {items.map((item) => {
        const dotStyle: DotStyle = { '--c': item.color }
        return (
          <button
            key={item.key}
            type="button"
            aria-label={item.label}
            title={item.label}
            onPointerDown={(ev) => ev.stopPropagation()}
            onDoubleClick={(ev) => ev.stopPropagation()}
            onClick={(ev) => {
              ev.stopPropagation()
              onOpenSrc(item.anchor)
            }}
          >
            <i className="board-dot" style={dotStyle} aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}

export function MountBadges({ mounted, chosen }: MountBadgesProps): ReactElement | null {
  if (!mounted && !chosen) {
    return null
  }
  return (
    <>
      {mounted ? (
        <i className="board-anchor" aria-hidden="true">
          <Anchor size={BADGE_ICON} strokeWidth={2} />
        </i>
      ) : null}
      {chosen ? (
        <i className="board-tick" aria-hidden="true">
          <Check size={BADGE_ICON} strokeWidth={2} />
        </i>
      ) : null}
    </>
  )
}

export function CollapsePill({ closed, hidden, onFold }: CollapsePillProps): ReactElement | null {
  if (hidden <= 0) {
    return null
  }
  return (
    <button
      type="button"
      className={closed ? CLS_FOLD_CLOSED : CLS_FOLD}
      aria-label={closed ? LABEL_EXPAND : LABEL_COLLAPSE}
      onPointerDown={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
      onClick={(ev) => {
        ev.stopPropagation()
        onFold()
      }}
    >
      <span>{closed ? `+${String(hidden)}` : <Minus size={FOLD_ICON} />}</span>
    </button>
  )
}

export function InlineEditor({ init, onSave, onCancel }: InlineEditorProps): ReactElement {
  const [title, setTitle] = useState(init.title)
  const [note, setNote] = useState(init.note)
  const [tone, setTone] = useState<TagTone>(() => resolveTone(init.tagColor))
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const submit = (ev?: FormEvent): void => {
    ev?.preventDefault()
    if (title.trim()) {
      onSave({ title: title.trim(), note: note.trim(), tagColor: tone })
    }
  }

  return (
    <form
      className="board-editor"
      onSubmit={submit}
      onKeyDown={(ev) => _handleFormKey(ev, submit, onCancel)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onClick={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
    >
      <input
        ref={inputRef}
        data-content=""
        aria-label="Title"
        maxLength={80}
        value={title}
        onChange={(ev) => setTitle(ev.target.value)}
      />
      <textarea
        data-content=""
        aria-label="Note"
        maxLength={4000}
        value={note}
        onChange={(ev) => setNote(ev.target.value)}
      />
      <EditorBar tone={tone} onTone={setTone} onCancel={onCancel} />
    </form>
  )
}

interface EditorBarProps {
  readonly tone: TagTone
  readonly onTone: (next: TagTone) => void
  readonly onCancel: () => void
}

function EditorBar({ tone, onTone, onCancel }: EditorBarProps): ReactElement {
  return (
    <div className="board-editor-bar">
      <div className="board-editor-tags">
        {EDITOR_TAGS.map((item) => {
          const style: DotStyle = { '--c': tagVar(item) }
          return (
            <button
              key={item}
              type="button"
              aria-label={TAG_NAME[item]}
              aria-pressed={tone === item}
              onClick={() => onTone(item)}
            >
              <i className="board-dot" style={style} aria-hidden="true" />
            </button>
          )
        })}
      </div>
      <div className="board-editor-tags">
        <button type="button" aria-label="Cancel" onClick={onCancel}>
          <X size={FORM_ICON} />
        </button>
        <button type="submit" aria-label="Save">
          <Check size={FORM_ICON} />
        </button>
      </div>
    </div>
  )
}

function _handleFormKey(
  ev: KeyboardEvent<HTMLFormElement>,
  onSubmit: () => void,
  onCancel: () => void,
): void {
  ev.stopPropagation()
  if (ev.key === KEY_ESC) {
    ev.preventDefault()
    onCancel()
    return
  }
  if (ev.key === KEY_ENTER && (ev.metaKey || ev.ctrlKey)) {
    ev.preventDefault()
    onSubmit()
  }
}
