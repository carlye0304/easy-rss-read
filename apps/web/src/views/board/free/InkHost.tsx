import { useEffect } from 'react'
import type { ReactElement, RefObject } from 'react'
import { INK_SCOPE } from '@easy-rss/shared'
import type { InkScope, NodeShape } from '@easy-rss/shared'
import { CanvasDock } from '@/components/board/CanvasDock'
import { InkLayer } from '@/components/board/InkLayer'
import type { Point } from '@/domain/board'
import { screenToWorld } from '@/domain/tree/viewport'
import type { Viewport } from '@/domain/tree/viewport'
import {
  eraseInkStroke,
  inkKey,
  loadInk,
  saveInkStroke,
  setDrawMode,
  setInkColor,
  undoLastInk,
  useInk,
} from '@/store/canvas/ink-store'

export function CanvasDockHost({
  boardId,
  onAddShape,
}: {
  readonly boardId: string
  readonly onAddShape: (shape: NodeShape) => void
}): ReactElement {
  const ink = useInk()
  return (
    <CanvasDock
      mode={ink.mode}
      color={ink.color}
      onMode={setDrawMode}
      onColor={setInkColor}
      onAddShape={onAddShape}
      onUndoInk={() => { if (boardId) { void undoLastInk(INK_SCOPE.BOARD, boardId) } }}
    />
  )
}

export function BoardInkHost({
  boardId,
  canvasRef,
  viewport,
}: {
  readonly boardId: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly viewport: Viewport
}): ReactElement | null {
  if (!boardId) {
    return null
  }
  return (
    <ScopedInk
      scope={INK_SCOPE.BOARD}
      scopeId={boardId}
      hostRef={canvasRef}
      worldSpace
      toLocal={(client) => {
        const rect = canvasRef.current?.getBoundingClientRect()
        return rect
          ? screenToWorld(client, { x: rect.left, y: rect.top, w: rect.width, h: rect.height }, viewport)
          : client
      }}
    />
  )
}

function ScopedInk({
  scope,
  scopeId,
  hostRef,
  toLocal,
  worldSpace,
}: {
  readonly scope: InkScope
  readonly scopeId: string
  readonly hostRef: RefObject<HTMLElement | null>
  readonly toLocal: (client: Point) => Point
  readonly worldSpace?: boolean
}): ReactElement {
  const ink = useInk()
  const strokes = ink.buckets[inkKey(scope, scopeId)] ?? []
  useEffect(() => {
    void loadInk(scope, scopeId)
  }, [scope, scopeId])

  return (
    <InkLayer
      mode={ink.mode}
      color={ink.color}
      strokes={strokes}
      hostRef={hostRef}
      toLocal={toLocal}
      worldSpace={worldSpace}
      onSave={(tool, pts) => { void saveInkStroke(scope, scopeId, tool, pts) }}
      onErase={(id) => { void eraseInkStroke(scope, scopeId, id) }}
    />
  )
}
