import { useEffect } from 'react'
import type { ReactElement, RefObject } from 'react'
import { INK_SCOPE } from '@easy-rss/shared'
import type { InkScope } from '@easy-rss/shared'
import { CanvasDock } from '@/components/board/CanvasDock'
import { InkLayer } from '@/components/board/InkLayer'
import type { BoardScene } from '@/components/board/live/BoardScene'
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
  scene,
  getVp,
}: {
  readonly boardId: string
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly liveInkRef: RefObject<HTMLCanvasElement | null>
  readonly scene: BoardScene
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
      scene={scene}
      toLocal={(client, rect) => (
        screenToWorld(client, { x: rect.left, y: rect.top, w: rect.width, h: rect.height }, getVp())
      )}
    />
  )
}

function ScopedInk({
  scope,
  scopeId,
  hostRef,
  liveCanvasRef,
  scene,
  toLocal,
}: {
  readonly scope: InkScope
  readonly scopeId: string
  readonly hostRef: RefObject<HTMLElement | null>
  readonly liveCanvasRef: RefObject<HTMLCanvasElement | null>
  readonly scene: BoardScene
  readonly toLocal: (client: Point, hostRect: DOMRect) => Point
}): ReactElement {
  const ink = useInk()
  const strokes = ink.buckets[inkKey(scope, scopeId)] ?? []
  useEffect(() => {
    void loadInk(scope, scopeId)
  }, [scope, scopeId])
  useEffect(() => {
    scene.setStrokes(strokes)
  }, [scene, strokes])

  return (
    <InkLayer
      mode={ink.mode}
      color={ink.color}
      strokes={strokes}
      hostRef={hostRef}
      liveCanvasRef={liveCanvasRef}
      toLocal={toLocal}
      worldSpace
      hideSvg
      disabled={ink.shape !== null}
      onHideIds={(hidden) => { scene.setHiddenInk(hidden) }}
      onSave={(tool, pts) => { void saveInkStroke(scope, scopeId, tool, pts) }}
      onErase={(ids) => { void eraseInkBatch(scope, scopeId, ids) }}
    />
  )
}
