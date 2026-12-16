import { useMemo } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { NODE_SHAPE } from '@easy-rss/shared'
import type { MapNode, NodeShape } from '@easy-rss/shared'
import { BoardScene } from '@/components/board/live/BoardScene'
import type { LayerDir, NodeBox } from '@/domain/board'
import type { NodeSpot } from '@/domain/tree/layout'
import type { Viewport } from '@/domain/tree/viewport'
import * as batchOps from '@/store/canvas/batch-ops'
import type { BatchMove } from '@/store/canvas/batch-ops'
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
  readonly nodes: readonly MapNode[]
  readonly selectedIds: readonly string[]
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
  readonly onBatchCorner: () => void
  readonly onLayer: (nodeId: string, dir: LayerDir) => void
  readonly onEditRel: (edgeId: string, label: string) => void
}

export function usePanelFree(input: PanelFreeIn): PanelFreeOut {
  const tool = useInkTool()
  const { scene } = input
  useToolKeys(true)

  const freeBox = useFreeBox({
    spots: input.spots,
    selectedIds: input.selectedIds,
    getVp: input.getVp,
    worldRef: input.worldRef,
    scene,
    onPlace: _onPlace,
    onPlaceBatch: _onPlaceBatch,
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
  const { nodes, selectedIds } = input
  return useMemo(
    (): PanelFreeOut => ({
      ...freeBox,
      shapeActive,
      scene,
      onDrawDown,
      onSetShape: _onSetShape,
      onBatchCorner: () => _onBatchCorner(nodes, selectedIds),
      onLayer: _onLayer,
      onEditRel: _onEditRel,
    }),
    [freeBox, shapeActive, scene, onDrawDown, nodes, selectedIds],
  )
}

function _onPlace(id: string, x: number, y: number): void {
  void freeOps.placeFreeNode(id, x, y)
}

function _onPlaceBatch(moves: readonly BatchMove[]): void {
  void batchOps.placeFreeBatch(moves)
}

function _onBatchCorner(nodes: readonly MapNode[], selectedIds: readonly string[]): void {
  const picked = nodes.filter((n) => selectedIds.includes(n.id) && (n.shape === NODE_SHAPE.CARD || n.shape === NODE_SHAPE.RECT))
  if (picked.length === 0) {
    return
  }
  const allSharp = picked.every((n) => n.shape === NODE_SHAPE.RECT)
  void batchOps.setCornerBatch(
    picked.map((n) => n.id),
    allSharp ? NODE_SHAPE.CARD : NODE_SHAPE.RECT,
  )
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
