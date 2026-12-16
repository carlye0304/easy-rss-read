import type { MapNode } from '@easy-rss/shared'
import { bucketTree, hasCycle } from '@/domain/tree/forest'

export const DROP_ZONE = Object.freeze({
  BEFORE: 'before',
  INSIDE: 'inside',
  AFTER: 'after',
} as const)

export type DropZone = (typeof DROP_ZONE)[keyof typeof DROP_ZONE]

export const TREE_ACT = Object.freeze({
  INDENT: 'indent',
  OUTDENT: 'outdent',
  UP: 'up',
  DOWN: 'down',
} as const)

export type TreeAct = (typeof TREE_ACT)[keyof typeof TREE_ACT]

export interface MoveSlot {
  readonly parentId: string | null
  readonly index?: number
}

export interface RectBand {
  readonly top: number
  readonly height: number
}

interface PatchCtx {
  readonly nodeId: string
  readonly nextParent: string | null
  readonly oldParent: string | null
  readonly oldOrder: ReadonlyMap<string, number>
  readonly newOrder: ReadonlyMap<string, number>
}

const ZONE_TOP = 0.25
const ZONE_BOT = 0.75
const PART_PX = 5

export function hitDropZone(clientY: number, rect: RectBand): DropZone {
  if (rect.height <= 0) {
    return DROP_ZONE.INSIDE
  }
  const ratio = (clientY - rect.top) / rect.height
  if (ratio < ZONE_TOP) {
    return DROP_ZONE.BEFORE
  }
  if (ratio > ZONE_BOT) {
    return DROP_ZONE.AFTER
  }
  return DROP_ZONE.INSIDE
}

export function dropMove(
  nodes: readonly MapNode[],
  dragId: string,
  targetId: string,
  zone: DropZone,
): MoveSlot | null {
  if (dragId === targetId) {
    return null
  }
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const drag = byId.get(dragId)
  const target = byId.get(targetId)
  if (!drag || !target) {
    return null
  }
  if (zone === DROP_ZONE.INSIDE) {
    return hasCycle(nodes, dragId, targetId) ? null : { parentId: targetId }
  }
  return _siblingSlot(nodes, byId, dragId, target, zone === DROP_ZONE.AFTER)
}

export function stepMove(
  nodes: readonly MapNode[],
  nodeId: string,
  act: TreeAct,
): MoveSlot | null {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const node = byId.get(nodeId)
  if (!node) {
    return null
  }
  if (act === TREE_ACT.OUTDENT) {
    return _outdentSlot(nodes, byId, node)
  }
  const parentId = _cleanParent(node, byId)
  const sibs = bucketTree(nodes).get(parentId) ?? []
  const idx = sibs.findIndex((item) => item.id === nodeId)
  if (idx < 0) {
    return null
  }
  return _sibActSlot(nodes, sibs, idx, parentId, act)
}

export function siblingShift(
  nodes: readonly MapNode[],
  dragId: string,
  targetId: string,
  zone: DropZone,
): ReadonlyMap<string, number> {
  if (_skipShift(nodes, dragId, targetId, zone)) {
    return new Map()
  }
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const target = byId.get(targetId)
  if (!target) {
    return new Map()
  }
  const parentId = _cleanParent(target, byId)
  const sibs = bucketTree(nodes).get(parentId) ?? []
  const hitIdx = sibs.findIndex((item) => item.id === targetId)
  if (hitIdx < 0) {
    return new Map()
  }
  const splitAt = hitIdx + (zone === DROP_ZONE.AFTER ? 1 : 0)
  return _fillShifts(sibs, dragId, splitAt)
}

// 本地先行应用 move，使拖拽松手与快捷键即刻触发连续 FLIP
export function applyLocalMove(
  nodes: readonly MapNode[],
  nodeId: string,
  slot: MoveSlot,
): MapNode[] {
  if (hasCycle(nodes, nodeId, slot.parentId)) {
    return [...nodes]
  }
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const moving = byId.get(nodeId)
  if (!moving) {
    return [...nodes]
  }
  const buckets = bucketTree(nodes)
  const oldParent = _cleanParent(moving, byId)
  const oldOrder = _reindexIds(
    (buckets.get(oldParent) ?? []).filter((item) => item.id !== nodeId).map((item) => item.id),
  )
  const restNew = (buckets.get(slot.parentId) ?? [])
    .filter((item) => item.id !== nodeId)
    .map((item) => item.id)
  const at = Math.min(Math.max(slot.index ?? restNew.length, 0), restNew.length)
  const newOrder = _reindexIds([...restNew.slice(0, at), nodeId, ...restNew.slice(at)])
  const ctx: PatchCtx = {
    nodeId,
    nextParent: slot.parentId,
    oldParent,
    oldOrder,
    newOrder,
  }
  return nodes.map((item) => _applyPatch(item, ctx))
}

function _skipShift(
  nodes: readonly MapNode[],
  dragId: string,
  targetId: string,
  zone: DropZone,
): boolean {
  return zone === DROP_ZONE.INSIDE || dragId === targetId || hasCycle(nodes, dragId, targetId)
}

function _fillShifts(
  sibs: readonly MapNode[],
  dragId: string,
  splitAt: number,
): ReadonlyMap<string, number> {
  const shifts = new Map<string, number>()
  for (const [idx, item] of sibs.entries()) {
    if (item.id !== dragId) {
      shifts.set(item.id, idx < splitAt ? -PART_PX : PART_PX)
    }
  }
  return shifts
}

function _cleanParent(node: MapNode, byId: ReadonlyMap<string, MapNode>): string | null {
  const pid = node.parentId
  if (!pid || pid === node.id || !byId.has(pid)) {
    return null
  }
  return pid
}

function _siblingSlot(
  nodes: readonly MapNode[],
  byId: ReadonlyMap<string, MapNode>,
  dragId: string,
  target: MapNode,
  after: boolean,
): MoveSlot | null {
  const parentId = _cleanParent(target, byId)
  if (hasCycle(nodes, dragId, parentId)) {
    return null
  }
  const sibs = (bucketTree(nodes).get(parentId) ?? []).filter((item) => item.id !== dragId)
  const targetIdx = sibs.findIndex((item) => item.id === target.id)
  if (targetIdx < 0) {
    return null
  }
  return { parentId, index: targetIdx + (after ? 1 : 0) }
}

function _outdentSlot(
  nodes: readonly MapNode[],
  byId: ReadonlyMap<string, MapNode>,
  node: MapNode,
): MoveSlot | null {
  const parentId = _cleanParent(node, byId)
  const parent = parentId ? byId.get(parentId) : undefined
  if (!parent) {
    return null
  }
  return _siblingSlot(nodes, byId, node.id, parent, true)
}

function _sibActSlot(
  nodes: readonly MapNode[],
  sibs: readonly MapNode[],
  idx: number,
  parentId: string | null,
  act: TreeAct,
): MoveSlot | null {
  if (act === TREE_ACT.INDENT) {
    return _indentSlot(nodes, sibs, idx)
  }
  if (act === TREE_ACT.UP) {
    return idx > 0 ? { parentId, index: idx - 1 } : null
  }
  return idx < sibs.length - 1 ? { parentId, index: idx + 1 } : null
}

function _indentSlot(
  nodes: readonly MapNode[],
  sibs: readonly MapNode[],
  idx: number,
): MoveSlot | null {
  if (idx <= 0) {
    return null
  }
  const prev = sibs[idx - 1]
  const moving = sibs[idx]
  if (!prev || !moving || hasCycle(nodes, moving.id, prev.id)) {
    return null
  }
  return { parentId: prev.id }
}

function _reindexIds(ids: readonly string[]): ReadonlyMap<string, number> {
  const map = new Map<string, number>()
  for (const [idx, id] of ids.entries()) {
    map.set(id, idx)
  }
  return map
}

function _applyPatch(item: MapNode, ctx: PatchCtx): MapNode {
  if (item.id === ctx.nodeId) {
    return {
      ...item,
      parentId: ctx.nextParent,
      sortOrder: ctx.newOrder.get(item.id) ?? 0,
      inbox: false,
    }
  }
  if (item.id === ctx.nextParent) {
    return _openTarget(item)
  }
  return _patchOrder(item, ctx)
}

function _openTarget(item: MapNode): MapNode {
  if (!item.collapsed && !item.inbox) {
    return item
  }
  return { ...item, collapsed: false, inbox: false }
}

function _patchOrder(item: MapNode, ctx: PatchCtx): MapNode {
  const inNew = ctx.newOrder.get(item.id)
  if (inNew !== undefined) {
    return item.sortOrder === inNew ? item : { ...item, sortOrder: inNew }
  }
  if (ctx.oldParent === ctx.nextParent) {
    return item
  }
  const inOld = ctx.oldOrder.get(item.id)
  if (inOld !== undefined && item.sortOrder !== inOld) {
    return { ...item, sortOrder: inOld }
  }
  return item
}
