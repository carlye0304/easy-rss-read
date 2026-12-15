import { useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import type { LiveRefs } from '@/components/board/live/LiveOverlay'
import type { NodeSpot } from '@/domain/tree/layout'
import type { Viewport } from '@/domain/tree/viewport'
import * as freeOps from '@/store/canvas/canvas-ops'
import { setShapeTool, useInk } from '@/store/canvas/ink-store'
import { useDrawShape } from '@/views/board/free/useDrawShape'
import { useFreeBox } from '@/views/board/free/useFreeBox'
import type { FreeBoxOut } from '@/views/board/free/useFreeBox'
import { useToolKeys } from '@/views/board/free/toolKeys'

export type { FreeBoxOut, LiveRefs }

export interface PanelFreeIn {
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly getVp: () => Viewport
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
}

export interface PanelFreeOut extends FreeBoxOut {
  readonly shapeActive: boolean
  readonly liveRefs: LiveRefs
  readonly onDrawDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onSetShape: (nodeId: string, shape: NodeShape) => void
  readonly onEditRel: (edgeId: string, label: string) => void
}

export function usePanelFree(input: PanelFreeIn): PanelFreeOut {
  const ink = useInk()
  const guidesRef = useRef<SVGSVGElement | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const sizeRef = useRef<HTMLSpanElement | null>(null)
  const liveRefs = useMemo<LiveRefs>(() => ({ guidesRef, boxRef, sizeRef }), [])
  useToolKeys(true)

  const freeBox = useFreeBox({
    spots: input.spots,
    getVp: input.getVp,
    worldRef: input.worldRef,
    liveRefs,
    onPlace: (id, x, y) => { void freeOps.placeFreeNode(id, x, y) },
    onResize: (id, box) => { void freeOps.resizeNode(id, box) },
    onResetSize: (id) => { void freeOps.resetNodeSize(id) },
  })

  const onDrawDown = useDrawShape({
    shape: ink.shape,
    locked: ink.locked,
    spots: input.spots,
    getVp: input.getVp,
    canvasRef: input.canvasRef,
    liveRefs,
    onCommit: (shape, box) => { void freeOps.addDrawnShape(shape, box) },
    onResetTool: () => { setShapeTool(null) },
  })

  return {
    ...freeBox,
    shapeActive: ink.shape !== null,
    liveRefs,
    onDrawDown,
    onSetShape: (id, shape) => { void freeOps.setNodeShape(id, shape) },
    onEditRel: (edgeId, label) => { void freeOps.saveEdgeLabel(edgeId, label) },
  }
}
