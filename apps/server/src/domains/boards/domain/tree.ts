import type { MapNode } from '@easy-rss/shared'

// 某父节点（null = 根）下的子节点，按排序号、再按创建先后
export function kidsOf(nodes: MapNode[], parentId: string | null): MapNode[] {
  return nodes
    .filter((node) => node.parentId === parentId)
    .toSorted((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
}

// 节点自身加全部后代；旧数据里有环也不会死循环
export function subtreeOf(nodes: MapNode[], id: string): Set<string> {
  const found = new Set([id])
  const queue = [id]
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const node of nodes) {
      if (node.parentId === at && !found.has(node.id)) {
        found.add(node.id)
        queue.push(node.id)
      }
    }
  }
  return found
}

// 多个节点连同后代
export function subtreesOf(nodes: MapNode[], ids: string[]): Set<string> {
  return new Set(ids.flatMap((id) => [...subtreeOf(nodes, id)]))
}

// 从 parentId 往上找第一个不在 skip 里的祖先（null = 根）
export function liftOut(nodes: MapNode[], parentId: string | null, skip: Set<string>): string | null {
  const seen = new Set<string>()
  let at = parentId
  while (at !== null && skip.has(at) && !seen.has(at)) {
    seen.add(at)
    const from: string = at
    at = nodes.find((node) => node.id === from)?.parentId ?? null
  }
  return at !== null && skip.has(at) ? null : at
}

// 把 id 插到列表第 index 位（越界则放末尾）
export function insertAt(ids: string[], id: string, index: number): string[] {
  const at = Math.min(Math.max(index, 0), ids.length)
  return [...ids.slice(0, at), id, ...ids.slice(at)]
}
