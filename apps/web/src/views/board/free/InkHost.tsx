import { useEffect } from 'react'
import type { ReactElement, RefObject } from 'react'
import { INK_SCOPE } from '@easy-rss/shared'
import type { InkScope } from '@easy-rss/shared'
import { CanvasDock } from '@/components/board/CanvasDock'
import { InkLayer } from '@/components/board/InkLayer'
import type { Point } from '@/domain/board'
import { screenToWorld } from '@/domain/tree/viewport'
import type { Viewport } from '@/domain/tree/viewport'
import {
  eraseInkBatch,
  inkKey,
  loadInk,
  saveInkStroke,
  setDrawMode,
  setInkColor,
  setShapeTool,
  toggleLock,
  undoLastInk,
  useInk,
} from '@/store/canvas/ink-store'

export function CanvasDockHost({ boardId }: { readonly boardId: string }): ReactElement {
  const ink = useInk()
  return (
    <CanvasDock
      mode={ink.mode}
      shape={ink.shape}
      locked={ink.locked}
      color={ink.color}
      onMode={setDrawMode}
      onShape={setShapeTool}
      onLock={toggleLock}
      onColor={setInkColor}
      onUndoInk={() => { if (boardId) { void undoLastInk(INK_SCOPE.BOARD, boardId) } }}
    />
  )
}

export function BoardInkHost({
  boardId,
  canvasRef,
  liveInkRef,
  getVp,
}: {
  readonly boardId: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly liveInkRef: RefObject<HTMLCanvasElement | null>
  readonly getVp: () => Viewport
}): ReactElement | null {
  if (!boardId) {
    return null
  }
  return (
    <ScopedInk
      scope={INK_SCOPE.BOARD}
      scopeId={boardId}
      hostRef={canvasRef}
      liveCanvasRef={liveInkRef}
      worldSpace
      toLocal={(client) => {
        const rect = canvasRef.current?.getBoundingClientRect()
        return rect
          ? screenToWorld(client, { x: rect.left, y: rect.top, w: rect.width, h: rect.height }, getVp())
          : client
      }}
    />
  )
}

function ScopedInk({
  scope,
  scopeId,
  hostRef,
  liveCanvasRef,
  toLocal,
  worldSpace,
}: {
  readonly scope: InkScope
  readonly scopeId: string
  readonly hostRef: RefObject<HTMLElement | null>
  readonly liveCanvasRef: RefObject<HTMLCanvasElement | null>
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
      liveCanvasRef={liveCanvasRef}
      toLocal={toLocal}
      worldSpace={worldSpace}
      disabled={ink.shape !== null}
      onSave={(tool, pts) => { void saveInkStroke(scope, scopeId, tool, pts) }}
      onErase={(ids) => { void eraseInkBatch(scope, scopeId, ids) }}
    />
  )
}
