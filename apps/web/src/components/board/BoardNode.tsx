import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  RefObject,
} from 'react'
import { Layers } from 'lucide-react'
import { NODE_KIND } from '@easy-rss/shared'
import type { MapNode } from '@easy-rss/shared'
import type { Point, Size } from '@/domain/board'

export interface BoardNodeProps {
  readonly node: MapNode
  readonly spot: Point
  readonly selected: boolean
  readonly editing: boolean
  readonly dragging: boolean
  readonly target: boolean
  readonly onStartMove: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onStartWire: (nodeId: string, ev: ReactPointerEvent<HTMLElement>) => void
  readonly onStartEdit: (nodeId: string) => void
  readonly onSaveEdit: (nodeId: string, text: string) => void
  readonly onStopEdit: () => void
  readonly onOpenSrc: (node: MapNode) => void
  readonly onMeasure: (nodeId: string, size: Size) => void
}

interface NodeSealProps {
  readonly node: MapNode
  readonly onOpenSrc: (node: MapNode) => void
}

interface NodeEditorProps {
  readonly text: string
  readonly onSave: (text: string) => void
  readonly onCancel: () => void
}

interface NodeMetaProps {
  readonly node: MapNode
  readonly onOpenSrc: (node: MapNode) => void
}

interface NodeStyle extends CSSProperties {
  readonly '--node-ink'?: string
}

const KEY_ENTER = 'Enter'
const KEY_ESC = 'Escape'
const PX = 'px'
const FALLBACK_INK = 'var(--accent)'
const RESIZE_KEY = 'ResizeObserver'

export function BoardNode(props: BoardNodeProps): ReactElement {
  const { node, spot, selected, editing, dragging, target } = props
  const boxRef = useRef<HTMLElement | null>(null)
  useNodeSize(boxRef, node.id, props.onMeasure)

  return (
    <article
      ref={boxRef}
      className="map-node"
      data-node-id={node.id}
      data-kind={node.kind}
      data-inbox={node.inbox || undefined}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-target={target || undefined}
      style={_nodeStyle(spot, node.color)}
      onPointerDown={(ev) => (!editing ? props.onStartMove(node.id, ev) : undefined)}
      onDoubleClick={(ev) => {
        ev.stopPropagation()
        props.onStartEdit(node.id)
      }}
    >
      <NodeSeal node={node} onOpenSrc={props.onOpenSrc} />
      <div className="node-body">
        {editing ? (
          <NodeEditor
            text={node.text}
            onSave={(val) => props.onSaveEdit(node.id, val)}
            onCancel={props.onStopEdit}
          />
        ) : (
          <div className="node-text" data-content="">
            {node.text}
          </div>
        )}
        {!editing ? <NodeMeta node={node} onOpenSrc={props.onOpenSrc} /> : null}
      </div>
      <button
        type="button"
        className="node-ring"
        aria-label="Link node"
        onPointerDown={(ev) => {
          ev.stopPropagation()
          props.onStartWire(node.id, ev)
        }}
        onDoubleClick={(ev) => ev.stopPropagation()}
      />
    </article>
  )
}

function NodeSeal({ node, onOpenSrc }: NodeSealProps): ReactElement | null {
  const visible = node.kind === NODE_KIND.EXCERPT || Boolean(node.anchor) || Boolean(node.color)
  if (!visible) {
    return null
  }
  return (
    <button
      type="button"
      className="node-seal"
      aria-label="Source article"
      disabled={!node.anchor}
      onPointerDown={(ev) => ev.stopPropagation()}
      onDoubleClick={(ev) => ev.stopPropagation()}
      onClick={(ev) => {
        ev.stopPropagation()
        onOpenSrc(node)
      }}
    >
      <span className="node-seal-dot" />
    </button>
  )
}

function NodeEditor({ text, onSave, onCancel }: NodeEditorProps): ReactElement {
  const [draft, setDraft] = useState(text)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const doneRef = useRef(false)

  useEffect(() => {
    const el = inputRef.current
    if (el) {
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }
  }, [])

  const finish = (commit: boolean): void => {
    if (doneRef.current) {
      return
    }
    doneRef.current = true
    if (commit) {
      onSave(draft.trim())
      return
    }
    onCancel()
  }

  return (
    <textarea
      ref={inputRef}
      className="node-editor"
      aria-label="Node text"
      data-content=""
      rows={2}
      value={draft}
      onChange={(ev) => setDraft(ev.target.value)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={(ev) => _editorKey(ev, finish)}
    />
  )
}

function _editorKey(ev: KeyboardEvent<HTMLTextAreaElement>, finish: (commit: boolean) => void): void {
  ev.stopPropagation()
  if (ev.key === KEY_ENTER && !ev.shiftKey) {
    ev.preventDefault()
    finish(true)
  }
  if (ev.key === KEY_ESC) {
    ev.preventDefault()
    finish(false)
  }
}

function NodeMeta({ node, onOpenSrc }: NodeMetaProps): ReactElement | null {
  const carded = Boolean(node.cardId)
  if (!node.title && !carded) {
    return null
  }
  return (
    <div className="node-meta">
      {node.title ? (
        <button
          type="button"
          className="node-title-btn"
          aria-label="Source article"
          disabled={!node.anchor}
          onPointerDown={(ev) => ev.stopPropagation()}
          onDoubleClick={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation()
            onOpenSrc(node)
          }}
        >
          <span className="node-title" data-content="">
            {node.title}
          </span>
        </button>
      ) : null}
      {carded ? <Layers className="node-card-flag" size={13} strokeWidth={1.9} /> : null}
    </div>
  )
}

function useNodeSize(
  boxRef: RefObject<HTMLElement | null>,
  nodeId: string,
  onMeasure: (id: string, size: Size) => void,
): void {
  const fnRef = useRef(onMeasure)
  fnRef.current = onMeasure

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) {
      return
    }
    const report = (): void => {
      fnRef.current(nodeId, { w: el.offsetWidth, h: el.offsetHeight })
    }
    report()
    if (!(RESIZE_KEY in globalThis)) {
      return
    }
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [boxRef, nodeId])
}

function _nodeStyle(spot: Point, color: string): NodeStyle {
  return {
    left: `${String(spot.x)}${PX}`,
    top: `${String(spot.y)}${PX}`,
    '--node-ink': color || FALLBACK_INK,
  }
}
