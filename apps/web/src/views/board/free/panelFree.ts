import type { RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import type { GuideLine, LiveBox } from '@/domain/tree/guides'
import type { NodeSpot } from '@/domain/tree/layout'
import { screenToWorld } from '@/domain/tree/viewport'
import type { Viewport } from '@/domain/tree/viewport'
import * as freeOps from '@/store/canvas/canvas-ops'
import { useFreeBox } from '@/views/board/free/useFreeBox'
import type { FreeBoxOut } from '@/views/board/free/useFreeBox'

export type { FreeBoxOut, GuideLine, LiveBox }

export interface PanelFreeIn {
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly viewport: Viewport
  readonly canvasRef: RefObject<HTMLDivElement | null>
}

export interface PanelFreeOut extends FreeBoxOut {
  readonly onAddShape: (shape: NodeShape) => void
  readonly onSetShape: (nodeId: string, shape: NodeShape) => void
  readonly onEditRel: (edgeId: string, label: string) => void
}

const HALF = 0.5
const FALLBACK_X = 160
const FALLBACK_Y = 120

export function usePanelFree(input: PanelFreeIn): PanelFreeOut {
  const freeBox = useFreeBox({
    spots: input.spots,
    viewport: input.viewport,
    onPlace: (id, x, y) => { void freeOps.placeFreeNode(id, x, y) },
    onResize: (id, box) => { void freeOps.resizeNode(id, box) },
    onResetSize: (id) => { void freeOps.resetNodeSize(id) },
  })
  return {
    ...freeBox,
    onAddShape: (shape) => {
      const center = _canvasCenter(input.canvasRef, input.viewport)
      void freeOps.addShapeNode(shape, center.x, center.y)
    },
    onSetShape: (id, shape) => { void freeOps.setNodeShape(id, shape) },
    onEditRel: (edgeId, label) => { void freeOps.saveEdgeLabel(edgeId, label) },
  }
}

function _canvasCenter(
  canvasRef: RefObject<HTMLDivElement | null>,
  viewport: Viewport,
): { readonly x: number; readonly y: number } {
  const rect = canvasRef.current?.getBoundingClientRect()
  if (!rect) {
    return { x: FALLBACK_X, y: FALLBACK_Y }
  }
  return screenToWorld(
    { x: rect.left + rect.width * HALF, y: rect.top + rect.height * HALF },
    { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    viewport,
  )
}
