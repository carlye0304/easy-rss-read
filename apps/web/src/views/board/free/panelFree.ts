import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import { BoardScene } from '@/components/board/live/BoardScene'
import type { LayerDir } from '@/domain/board'
import type { NodeSpot } from '@/domain/tree/layout'
import type { Viewport } from '@/domain/tree/viewport'
import * as freeOps from '@/store/canvas/canvas-ops'
import { setShapeTool, useInk } from '@/store/canvas/ink-store'
import { useToolKeys } from '@/views/board/free/toolKeys'
import { useDrawShape } from '@/views/board/free/useDrawShape'
import { useFreeBox } from '@/views/board/free/useFreeBox'
import type { FreeBoxOut } from '@/views/board/free/useFreeBox'

export { BoardScene }
export type { FreeBoxOut }

export interface PanelFreeIn {
  readonly spots: ReadonlyMap<string, NodeSpot>
  readonly getVp: () => Viewport
  readonly canvasRef: RefObject<HTMLDivElement | null>
  readonly worldRef: RefObject<HTMLDivElement | null>
  readonly scene: BoardScene
}

export interface PanelFreeOut extends FreeBoxOut {
  readonly shapeActive: boolean
  readonly scene: BoardScene
  readonly onDrawDown: (ev: ReactPointerEvent<HTMLDivElement>) => void
  readonly onSetShape: (nodeId: string, shape: NodeShape) => void
  readonly onLayer: (nodeId: string, dir: LayerDir) => void
  readonly onEditRel: (edgeId: string, label: string) => void
}

export function usePanelFree(input: PanelFreeIn): PanelFreeOut {
  const ink = useInk()
  const { scene } = input
  useToolKeys(true)

  const freeBox = useFreeBox({
    spots: input.spots,
    getVp: input.getVp,
    worldRef: input.worldRef,
    scene,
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
    scene,
    onCommit: (shape, box) => { void freeOps.addDrawnShape(shape, box) },
    onResetTool: () => { setShapeTool(null) },
  })

  return {
    ...freeBox,
    shapeActive: ink.shape !== null,
    scene,
    onDrawDown,
    onSetShape: (id, shape) => { void freeOps.setNodeShape(id, shape) },
    onLayer: (id, dir) => { void freeOps.moveNodeLayer(id, dir) },
    onEditRel: (edgeId, label) => { void freeOps.saveEdgeLabel(edgeId, label) },
  }
}
