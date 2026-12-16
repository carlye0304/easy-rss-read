import { useMemo } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { NodeShape } from '@easy-rss/shared'
import { BoardScene } from '@/components/board/live/BoardScene'
import type { LayerDir, NodeBox } from '@/domain/board'
import type { NodeSpot } from '@/domain/tree/layout'
import type { Viewport } from '@/domain/tree/viewport'
import * as freeOps from '@/store/canvas/canvas-ops'
import { setShapeTool, useInkTool } from '@/store/canvas/ink-store'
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
  const tool = useInkTool()
  const { scene } = input
  useToolKeys(true)

  const freeBox = useFreeBox({
    spots: input.spots,
    getVp: input.getVp,
    worldRef: input.worldRef,
    scene,
    onPlace: _onPlace,
    onResize: _onResize,
    onResetSize: _onResetSize,
  })

  const onDrawDown = useDrawShape({
    shape: tool.shape,
    locked: tool.locked,
    spots: input.spots,
    getVp: input.getVp,
    canvasRef: input.canvasRef,
    scene,
    onCommit: _onCommit,
    onResetTool: _onResetTool,
  })

  const shapeActive = tool.shape !== null
  return useMemo(
    (): PanelFreeOut => ({
      ...freeBox,
      shapeActive,
      scene,
      onDrawDown,
      onSetShape: _onSetShape,
      onLayer: _onLayer,
      onEditRel: _onEditRel,
    }),
    [freeBox, shapeActive, scene, onDrawDown],
  )
}

function _onPlace(id: string, x: number, y: number): void {
  void freeOps.placeFreeNode(id, x, y)
}

function _onResize(id: string, box: NodeBox): void {
  void freeOps.resizeNode(id, box)
}

function _onResetSize(id: string): void {
  void freeOps.resetNodeSize(id)
}

function _onCommit(shape: NodeShape, box: NodeBox): void {
  void freeOps.addDrawnShape(shape, box)
}

function _onResetTool(): void {
  setShapeTool(null)
}

function _onSetShape(id: string, shape: NodeShape): void {
  void freeOps.setNodeShape(id, shape)
}

function _onLayer(id: string, dir: LayerDir): void {
  void freeOps.moveNodeLayer(id, dir)
}

function _onEditRel(edgeId: string, label: string): void {
  void freeOps.saveEdgeLabel(edgeId, label)
}
