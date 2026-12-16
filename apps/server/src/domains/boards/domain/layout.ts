export interface Spot {
  x: number
  y: number
}

// 参与排版的树节点：order = 同级排序号；collapsed 的后代不占位置；frame 四周多留外框间距
export interface TreeItem {
  id: string
  parentId: string | null
  order: number
  collapsed: boolean
  frame: boolean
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
const FRAME_PAD = 48
const HALF = 2

interface Walk {
  kids: Map<string, TreeItem[]>
  spots: Map<string, Spot>
  seen: Set<string>
  y: number
}

// 收件区卡堆：每张往下错开 24px，左右交替错开 24px（前端再配 ±6° 交错旋转）
export function inboxSpot(index: number): Spot {
  const slot = index % INBOX_WRAP
  return {
    x: INBOX_X + (index % STAGGER) * INBOX_STEP,
    y: INBOX_Y + slot * INBOX_STEP,
  }
}

// 左→右整齐树：按 parentId + order 排；父节点不在本次排版里的当根；环上的节点按出现顺序补作根；
// 折叠节点的后代不占位置也不改坐标
export function layoutTree(items: TreeItem[]): Map<string, Spot> {
  const known = new Set(items.map((item) => item.id))
  const walk: Walk = { kids: _kidMap(items, known), spots: new Map(), seen: new Set(), y: TREE_Y }
  const roots = items.filter((item) => !item.parentId || !known.has(item.parentId))
  for (const item of [..._sorted(roots), ...items]) {
    if (!walk.seen.has(item.id)) {
      _place(walk, item, TREE_X)
    }
  }
  return walk.spots
}

function _kidMap(items: TreeItem[], known: Set<string>): Map<string, TreeItem[]> {
  const kids = new Map<string, TreeItem[]>()
  for (const item of items) {
    const parent = item.parentId
    if (!parent || parent === item.id || !known.has(parent)) {
      continue
    }
    kids.set(parent, [...(kids.get(parent) ?? []), item])
  }
  for (const [id, list] of kids) {
    kids.set(id, _sorted(list))
  }
  return kids
}

function _sorted(items: TreeItem[]): TreeItem[] {
  return items.toSorted((a, b) => a.order - b.order)
}

// 叶子逐行往下排；父节点纵向居中于首尾子节点之间，返回该节点的 y
function _place(walk: Walk, item: TreeItem, x: number): number {
  walk.seen.add(item.id)
  const kids = (walk.kids.get(item.id) ?? []).filter((kid) => !walk.seen.has(kid.id))
  if (item.collapsed) {
    _hide(walk, kids)
  }
  if (item.collapsed || kids.length === 0) {
    return _leaf(walk, item.id, x)
  }
  const pad = item.frame ? FRAME_PAD : 0
  walk.y += pad
  const ys = kids.map((kid) => _place(walk, kid, x + COL_W + pad))
  walk.y += pad
  const y = ((ys[0] ?? 0) + (ys.at(-1) ?? 0)) / HALF
  walk.spots.set(item.id, { x, y })
  return y
}

function _leaf(walk: Walk, id: string, x: number): number {
  const y = _nextRow(walk)
  walk.spots.set(id, { x, y })
  return y
}

function _nextRow(walk: Walk): number {
  const y = walk.y
  walk.y += ROW_H
  return y
}

// 折叠子树：整棵标记为已处理，坐标保持原样
function _hide(walk: Walk, kids: TreeItem[]): void {
  for (const kid of kids) {
    if (walk.seen.has(kid.id)) {
      continue
    }
    walk.seen.add(kid.id)
    _hide(walk, walk.kids.get(kid.id) ?? [])
  }
}
