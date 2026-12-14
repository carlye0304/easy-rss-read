export interface Spot {
  x: number
  y: number
}

export interface TreeLink {
  from: string
  to: string
}

// 收件区在画板左上角；整理后的树从收件区右侧开始向右展开
const INBOX_X = 40
const INBOX_Y = 40
const INBOX_STEP = 24
const INBOX_WRAP = 6
const STAGGER = 2
const TREE_X = 480
const TREE_Y = 40
const COL_W = 320
const ROW_H = 180
const HALF = 2

interface Walk {
  kids: Map<string, string[]>
  spots: Map<string, Spot>
  row: number
}

// 收件区卡堆：每张往下错开 24px，左右交替错开 24px（前端再配 ±6° 交错旋转）
export function inboxSpot(index: number): Spot {
  const slot = index % INBOX_WRAP
  return {
    x: INBOX_X + (index % STAGGER) * INBOX_STEP,
    y: INBOX_Y + slot * INBOX_STEP,
  }
}

// 新子节点放在父节点右侧一列，排在最后一个兄弟下方
export function childSpot(parent: Spot, last: Spot | null): Spot {
  return {
    x: parent.x + COL_W,
    y: last ? last.y + ROW_H : parent.y,
  }
}

// 左→右整齐树：无父节点的为根；每个节点只认第一条父边；环上的节点按出现顺序补作根
export function layoutTree(ids: string[], links: TreeLink[]): Map<string, Spot> {
  const { kids, hasParent } = _childMap(ids, links)
  const walk: Walk = { kids, spots: new Map(), row: 0 }
  const roots = ids.filter((id) => !hasParent.has(id))
  for (const id of [...roots, ...ids]) {
    if (walk.spots.has(id)) {
      continue
    }
    _place(walk, id, 0)
    walk.row += 1
  }
  return walk.spots
}

function _childMap(ids: string[], links: TreeLink[]): Pick<Walk, 'kids'> & { hasParent: Set<string> } {
  const known = new Set(ids)
  const hasParent = new Set<string>()
  const kids = new Map<string, string[]>()
  for (const link of links) {
    const usable = known.has(link.from) && known.has(link.to) && link.from !== link.to
    if (!usable || hasParent.has(link.to)) {
      continue
    }
    hasParent.add(link.to)
    kids.set(link.from, [...(kids.get(link.from) ?? []), link.to])
  }
  return { kids, hasParent }
}

// 叶子逐行往下排；父节点纵向居中于首尾子节点之间，返回该节点的 y
function _place(walk: Walk, id: string, depth: number): number {
  walk.spots.set(id, { x: TREE_X + depth * COL_W, y: TREE_Y })
  let first: number | null = null
  let last = TREE_Y
  for (const kid of walk.kids.get(id) ?? []) {
    if (walk.spots.has(kid)) {
      continue
    }
    last = _place(walk, kid, depth + 1)
    first ??= last
  }
  const y = first === null ? TREE_Y + walk.row++ * ROW_H : (first + last) / HALF
  walk.spots.set(id, { x: TREE_X + depth * COL_W, y })
  return y
}
