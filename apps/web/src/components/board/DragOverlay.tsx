import { createPortal } from 'react-dom'
import type { ReactElement } from 'react'
import type { MapNode } from '@easy-rss/shared'
import { GripDotsIcon } from '@/components/board/BoardGlyphs'
import type { DotStyle } from '@/components/board/NodeParts'
import { cardView, nodeOrigins, tagVar } from '@/domain/board'
import type { NodeBox } from '@/domain/board'

export interface GhostView {
  readonly node: MapNode
  readonly x: number
  readonly y: number
  readonly w: number
  readonly outline: boolean
}

export interface InsertBar {
  readonly x: number
  readonly y: number
  readonly w: number
}

export interface DragOverlayProps {
  readonly ghost: GhostView | null
  readonly insertBar: InsertBar | null
}

const PX = 'px'
const GRIP_SIZE = 18

export function DragOverlay({ ghost, insertBar }: DragOverlayProps): ReactElement | null {
  if (!ghost && !insertBar) {
    return null
  }
  return createPortal(
    <>
      {insertBar ? <InsertLine bar={insertBar} /> : null}
      {ghost ? <GhostCard ghost={ghost} /> : null}
    </>,
    document.body,
  )
}

function InsertLine({ bar }: { readonly bar: InsertBar }): ReactElement {
  return (
    <div
      className="board-insert"
      style={{
        left: `${String(bar.x)}${PX}`,
        top: `${String(bar.y)}${PX}`,
        width: `${String(bar.w)}${PX}`,
      }}
    />
  )
}

function GhostCard({ ghost }: { readonly ghost: GhostView }): ReactElement {
  const info = cardView(ghost.node)
  const origins = nodeOrigins(ghost.node)
  const tagStyle: DotStyle = { '--c': tagVar(ghost.node.tagColor, ghost.node.color) }
  const firstOrigin: DotStyle | null = origins[0] ? { '--c': origins[0].color } : null
  const box: NodeBox = { x: ghost.x, y: ghost.y, w: ghost.w, h: 0 }

  return (
    <div
      className="board-ghost"
      aria-hidden="true"
      style={{
        left: `${String(box.x)}${PX}`,
        top: `${String(box.y)}${PX}`,
        width: `${String(box.w)}${PX}`,
      }}
    >
      <div className="board-ghost-row">
        <i className="board-dot board-line-dot" style={tagStyle} />
        <div className="board-ghost-body">
          <h3 data-content="">{info.title}</h3>
          {info.subline ? <small data-content="">{info.subline}</small> : null}
        </div>
        {firstOrigin ? <i className="board-dot" style={firstOrigin} /> : null}
        {ghost.outline ? <GripDotsIcon size={GRIP_SIZE} /> : null}
      </div>
    </div>
  )
}
