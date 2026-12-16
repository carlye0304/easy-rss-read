import type { MapNode } from '@easy-rss/shared'

export interface FlatRow {
  readonly node: MapNode
  readonly depth: number
  readonly kids: number
  readonly hidden: number
}

export interface CrumbItem {
  readonly id: string | null
  readonly label: string
}

interface WalkCtx {
  readonly buckets: ReadonlyMap<string | null, readonly MapNode[]>
  readonly rows: FlatRow[]
  readonly seen: Set<string>
}

export function bucketTree(nodes: readonly MapNode[]): ReadonlyMap<string | null, readonly MapNode[]> {
  const known = new Set(nodes.map((node) => node.id))
  const groups = new Map<string | null, MapNode[]>()
  for (const node of nodes) {
    const key = _validParent(node, known)
    const list = groups.get(key)
    if (list) {
      list.push(node)
    } else {
      groups.set(key, [node])
    }
  }
  const sorted = new Map<string | null, readonly MapNode[]>()
  for (const [key, list] of groups) {
    sorted.set(key, [...list].sort(_bySortOrder))
  }
  return sorted
}

export function chainTo(nodes: readonly MapNode[], nodeId: string | null): readonly MapNode[] {
  if (!nodeId) {
    return []
  }
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const list: MapNode[] = []
  const seen = new Set<string>()
  let cur = byId.get(nodeId)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    list.unshift(cur)
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  }
  return list
}

export function hasCycle(nodes: readonly MapNode[], ancId: string, targetId: string | null): boolean {
  if (!targetId) {
    return false
  }
  if (ancId === targetId) {
    return true
  }
  return chainTo(nodes, targetId).some((item) => item.id === ancId)
}

export function countSubtree(
  buckets: ReadonlyMap<string | null, readonly MapNode[]>,
  nodeId: string,
): number {
  const seen = new Set<string>([nodeId])
  const queue = [...(buckets.get(nodeId) ?? [])]
  let total = 0
  for (let cur = queue.shift(); cur !== undefined; cur = queue.shift()) {
    if (seen.has(cur.id)) {
      continue
    }
    seen.add(cur.id)
    total += 1
    queue.push(...(buckets.get(cur.id) ?? []))
  }
  return total
}

export function visibleRoots(
  nodes: readonly MapNode[],
  buckets: ReadonlyMap<string | null, readonly MapNode[]>,
  focusId: string | null,
): readonly MapNode[] {
  if (focusId) {
    const hit = nodes.find((node) => node.id === focusId)
    if (hit) {
      return [hit]
    }
  }
  return buckets.get(null) ?? []
}

export function flattenTree(nodes: readonly MapNode[], focusId: string | null): readonly FlatRow[] {
  const buckets = bucketTree(nodes)
  const ctx: WalkCtx = { buckets, rows: [], seen: new Set() }
  for (const root of visibleRoots(nodes, buckets, focusId)) {
    _walkRow(ctx, root, 0)
  }
  return ctx.rows
}

export function buildCrumbs(
  rootLabel: string,
  nodes: readonly MapNode[],
  focusId: string | null,
  titleOf: (node: MapNode) => string,
): readonly CrumbItem[] {
  const head: CrumbItem = { id: null, label: rootLabel }
  if (!focusId) {
    return [head]
  }
  const trail = chainTo(nodes, focusId).map((node): CrumbItem => ({
    id: node.id,
    label: titleOf(node),
  }))
  return [head, ...trail]
}

export function openPathIds(nodes: readonly MapNode[], nodeId: string): readonly string[] {
  const chain = chainTo(nodes, nodeId)
  if (chain.length <= 1) {
    return []
  }
  return chain
    .slice(0, -1)
    .filter((item) => item.collapsed)
    .map((item) => item.id)
}

export function dedupeOrder(ids: readonly string[], valid?: ReadonlySet<string>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of ids) {
    const keep = id.length > 0 && !seen.has(id) && (!valid || valid.has(id))
    if (keep) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

export function pickRoots(nodes: readonly MapNode[], selectedIds: readonly string[]): string[] {
  const valid = new Set(nodes.map((node) => node.id))
  const ordered = dedupeOrder(selectedIds, valid)
  const chosen = new Set(ordered)
  return ordered.filter((id) => {
    const ancestors = chainTo(nodes, id).slice(0, -1)
    return !ancestors.some((anc) => chosen.has(anc.id))
  })
}

function _validParent(node: MapNode, known: ReadonlySet<string>): string | null {
  const pid = node.parentId
  if (!pid || pid === node.id || !known.has(pid)) {
    return null
  }
  return pid
}

function _bySortOrder(left: MapNode, right: MapNode): number {
  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder
  }
  return left.createdAt - right.createdAt
}

function _walkRow(ctx: WalkCtx, node: MapNode, depth: number): void {
  if (ctx.seen.has(node.id)) {
    return
  }
  ctx.seen.add(node.id)
  const children = ctx.buckets.get(node.id) ?? []
  const row: FlatRow = {
    node,
    depth,
    kids: children.length,
    hidden: countSubtree(ctx.buckets, node.id),
  }
  ctx.rows.push(row)
  if (node.collapsed) {
    return
  }
  for (const child of children) {
    _walkRow(ctx, child, depth + 1)
  }
}
