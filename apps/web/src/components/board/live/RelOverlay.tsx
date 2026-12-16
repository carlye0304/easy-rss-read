import { useEffect, useState } from 'react'
import type { FormEvent, MouseEvent, PointerEvent, ReactElement } from 'react'
import { Check, Pencil, Trash2 } from 'lucide-react'
import type { Point } from '@/domain/board'
import type { RelLine } from '@/domain/tree/viewport'

export interface RelPick {
  readonly id: string
  readonly fromId: string
  readonly toId: string
  readonly editing: boolean
}

export interface RelOverlayProps {
  readonly items: readonly RelLine[]
  readonly pick: RelPick | null
  readonly hoverId: string | null
  readonly onSelect: (rel: RelLine, editing: boolean) => void
  readonly onClose: () => void
  readonly onSave: (edgeId: string, label: string) => void
  readonly onDrop: (edgeId: string) => void
}

const PX = 'px'
const LBL_MAX = 40
const ICON_SM = 13
const ICON_MD = 14
const ARROW_LEN = 7
const ARROW_ANG = 0.44
const KEY_ESC = 'Escape'
const KEY_ENTER = 'Enter'
const KEY_DEL = 'Delete'
const KEY_BACK = 'Backspace'
const EV_KEY = 'keydown'
const INPUT_SEL = 'input,textarea,select,[contenteditable="true"]'
const CLS_HI = 'board-rel-hi'
const CLS_HI_ON = 'board-rel-hi is-chosen'

export function resolveRelPick(items: readonly RelLine[], pick: RelPick | null): RelLine | null {
  if (!pick) {
    return null
  }
  const byId = items.find((item) => item.id === pick.id)
  if (byId) {
    return byId
  }
  return items.find((item) => item.fromId === pick.fromId && item.toId === pick.toId) ?? null
}

// 关系边高亮、悬浮胶囊操作与原地标签编辑：支持单击选中按 Delete 删除，也支持一键改字或删边
export function RelOverlay(props: RelOverlayProps): ReactElement {
  const active = resolveRelPick(props.items, props.pick)
  const editing = Boolean(active && props.pick?.editing)
  const shown = active ?? _findById(props.items, props.hoverId)

  _useRelKeys(active, editing, props)

  return (
    <>
      {shown ? <RelHighlight rel={shown} chosen={active !== null} /> : null}
      <RelLabels items={props.items} hideId={active?.id ?? null} onEdit={(rel) => { props.onSelect(rel, true) }} />
      {active ? <ActiveRelPop rel={active} editing={editing} props={props} /> : null}
    </>
  )
}

function _findById(items: readonly RelLine[], id: string | null): RelLine | null {
  return id ? (items.find((item) => item.id === id) ?? null) : null
}

function ActiveRelPop({
  rel,
  editing,
  props,
}: {
  readonly rel: RelLine
  readonly editing: boolean
  readonly props: RelOverlayProps
}): ReactElement {
  const drop = (): void => {
    props.onClose()
    props.onDrop(rel.id)
  }
  if (!editing) {
    return <RelActionPill rel={rel} onEdit={() => { props.onSelect(rel, true) }} onDrop={drop} />
  }
  return (
    <EdgeLabelForm
      key={`${rel.fromId}->${rel.toId}`}
      rel={rel}
      onSave={(val) => {
        props.onClose()
        props.onSave(rel.id, val)
      }}
      onDrop={drop}
      onCancel={props.onClose}
    />
  )
}

function _useRelKeys(active: RelLine | null, editing: boolean, props: RelOverlayProps): void {
  const { onClose, onDrop, onSelect } = props
  useEffect(() => {
    if (!active || editing) {
      return undefined
    }
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.target instanceof Element && Boolean(ev.target.closest(INPUT_SEL))) {
        return
      }
      if (ev.key === KEY_DEL || ev.key === KEY_BACK) {
        ev.preventDefault()
        ev.stopPropagation()
        onClose()
        onDrop(active.id)
      } else if (ev.key === KEY_ENTER) {
        ev.preventDefault()
        onSelect(active, true)
      } else if (ev.key === KEY_ESC) {
        ev.preventDefault()
        onClose()
      }
    }
    window.addEventListener(EV_KEY, onKey, { capture: true })
    return () => { window.removeEventListener(EV_KEY, onKey, { capture: true }) }
  }, [active, editing, onClose, onDrop, onSelect])
}

function RelHighlight({ rel, chosen }: { readonly rel: RelLine; readonly chosen: boolean }): ReactElement {
  const cls = chosen ? CLS_HI_ON : CLS_HI
  return (
    <svg className="board-links" aria-hidden="true">
      <path className={cls} d={rel.d} />
      <path className={cls} data-arrow="" d={_arrowPath(rel.end, rel.endAng)} />
    </svg>
  )
}

function RelLabels({
  items,
  hideId,
  onEdit,
}: {
  readonly items: readonly RelLine[]
  readonly hideId: string | null
  readonly onEdit: (rel: RelLine) => void
}): ReactElement {
  return (
    <>
      {items.map((rel) => (!rel.label || rel.id === hideId ? null : (
        <button
          key={rel.id}
          type="button"
          data-rel-id={rel.id}
          className="board-rel-lbl"
          style={{ left: `${String(rel.mid.x)}${PX}`, top: `${String(rel.mid.y)}${PX}` }}
          onPointerDown={_stopPtr}
          onClick={(ev) => {
            ev.stopPropagation()
            onEdit(rel)
          }}
        >
          {rel.label}
        </button>
      )))}
    </>
  )
}

function RelActionPill({
  rel,
  onEdit,
  onDrop,
}: {
  readonly rel: RelLine
  readonly onEdit: () => void
  readonly onDrop: () => void
}): ReactElement {
  const pos = { left: `${String(rel.mid.x)}${PX}`, top: `${String(rel.mid.y)}${PX}` }
  return (
    <div className="board-rel-bar" role="toolbar" aria-label="Relation actions" style={pos} onPointerDown={_stopPtr} onClick={_stopMouse}>
      <button type="button" className="rel-bar-edit" aria-label="Edit edge label" onClick={onEdit}>
        <Pencil size={ICON_SM} aria-hidden="true" />
        {rel.label ? <span>{rel.label}</span> : null}
      </button>
      <button type="button" className="rel-bar-del" aria-label="Delete relation" onClick={onDrop}>
        <Trash2 size={ICON_SM} aria-hidden="true" />
      </button>
    </div>
  )
}

function EdgeLabelForm({
  rel,
  onSave,
  onDrop,
  onCancel,
}: {
  readonly rel: RelLine
  readonly onSave: (val: string) => void
  readonly onDrop: () => void
  readonly onCancel: () => void
}): ReactElement {
  const [val, setVal] = useState(rel.label)
  const pos = { left: `${String(rel.mid.x)}${PX}`, top: `${String(rel.mid.y)}${PX}` }
  const submit = (ev: FormEvent): void => {
    ev.preventDefault()
    onSave(val.trim())
  }
  return (
    <form className="board-rel-edit" style={pos} onSubmit={submit} onPointerDown={_stopPtr} onClick={_stopMouse}>
      <input
        autoFocus
        data-content=""
        aria-label="Edge label"
        maxLength={LBL_MAX}
        value={val}
        onChange={(ev) => setVal(ev.target.value)}
        onBlur={() => onSave(val.trim())}
        onKeyDown={(ev) => {
          ev.stopPropagation()
          if (ev.key === KEY_ESC) {
            ev.preventDefault()
            onCancel()
          }
        }}
      />
      <button type="submit" className="rel-edit-btn" aria-label="Save edge label" onPointerDown={_keepFocus}>
        <Check size={ICON_MD} aria-hidden="true" />
      </button>
      <button type="button" className="rel-edit-btn is-danger" aria-label="Delete relation" onPointerDown={_keepFocus} onClick={onDrop}>
        <Trash2 size={ICON_MD} aria-hidden="true" />
      </button>
    </form>
  )
}

function _stopPtr(ev: PointerEvent<HTMLElement>): void {
  ev.stopPropagation()
}

function _stopMouse(ev: MouseEvent<HTMLElement>): void {
  ev.stopPropagation()
}

function _keepFocus(ev: PointerEvent<HTMLButtonElement>): void {
  ev.preventDefault()
  ev.stopPropagation()
}

function _arrowPath(end: Point, ang: number): string {
  const x1 = end.x - ARROW_LEN * Math.cos(ang - ARROW_ANG)
  const y1 = end.y - ARROW_LEN * Math.sin(ang - ARROW_ANG)
  const x2 = end.x - ARROW_LEN * Math.cos(ang + ARROW_ANG)
  const y2 = end.y - ARROW_LEN * Math.sin(ang + ARROW_ANG)
  return `M ${String(x1)} ${String(y1)} L ${String(end.x)} ${String(end.y)} L ${String(x2)} ${String(y2)}`
}
