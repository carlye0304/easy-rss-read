import { z } from 'zod'
import type { Spot } from '@/domains/boards/domain/layout'
import { db } from '@/infra/db'

const PLACE_SQL = `UPDATE map_nodes SET parent_id = ?, sort_order = ?, updated_at = ?
  WHERE id = ? AND (parent_id IS NOT ? OR sort_order != ?)`
const SPOT_SQL = 'UPDATE map_nodes SET x = ?, y = ?, updated_at = ? WHERE id = ? AND (x != ? OR y != ?)'
const INBOX_SQL = 'UPDATE map_nodes SET inbox = 0, updated_at = ? WHERE id = ? AND inbox = 1'
const NEXT_SQL = `SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM map_nodes
  WHERE board_id = ? AND parent_id IS ?`

const countSchema = z.object({ n: z.number() })

// 只改父节点与排序号；位置没变的行不动
export function setPlace(id: string, parentId: string | null, order: number, now: number): void {
  db().prepare(PLACE_SQL).run(parentId, order, now, id, parentId, order)
}

export function setSpot(id: string, spot: Spot, now: number): void {
  db().prepare(SPOT_SQL).run(spot.x, spot.y, now, id, spot.x, spot.y)
}

export function leaveInbox(id: string, now: number): void {
  db().prepare(INBOX_SQL).run(now, id)
}

// 同一父节点（null = 根）下的下一个排序号
export function nextOrder(boardId: string, parentId: string | null): number {
  return countSchema.parse(db().prepare(NEXT_SQL).get(boardId, parentId)).n
}
