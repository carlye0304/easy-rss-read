import { z } from 'zod'
import { NODE_KIND, NODE_SHAPE, mergedSchema } from '@easy-rss/shared'
import type { Anchor, ExcerptMark, MapNode, MergedItem } from '@easy-rss/shared'
import { db } from '@/infra/db'

const COLS = `id, board_id, kind, text, summary, color, article_id, pid, sid, source_id,
  title, x, y, w, h, shape, free, card_id, inbox, created_at, updated_at, parent_id, sort_order, collapsed,
  card_title, note, tag_color, is_frame, extra_json`

const INSERT_SQL = `INSERT INTO map_nodes (${COLS}) VALUES (
  @id, @boardId, @kind, @text, @summary, @color, @articleId, @pid, @sid, @sourceId,
  @title, @x, @y, @w, @h, @shape, @free, @cardId, @inbox, @createdAt, @updatedAt, @parentId, @sortOrder, @collapsed,
  @cardTitle, @note, @tagColor, @isFrame, @extraJson)`
const UPDATE_SQL = `UPDATE map_nodes SET text = @text, summary = @summary, color = @color,
  x = @x, y = @y, w = @w, h = @h, shape = @shape, free = @free, card_id = @cardId, inbox = @inbox, updated_at = @updatedAt,
  parent_id = @parentId, sort_order = @sortOrder, collapsed = @collapsed, card_title = @cardTitle,
  note = @note, tag_color = @tagColor, is_frame = @isFrame, extra_json = @extraJson WHERE id = @id`
const DELETE_SQL = 'DELETE FROM map_nodes WHERE id = ?'
const UNLINK_SQL = 'UPDATE map_nodes SET card_id = NULL, updated_at = ? WHERE card_id = ?'
const BY_ID_SQL = `SELECT ${COLS} FROM map_nodes WHERE board_id = ? AND id = ?`
const LIST_SQL = `SELECT ${COLS} FROM map_nodes WHERE board_id = ? ORDER BY created_at, rowid`
const EMPTY_LIST = '[]'
const ANCHOR_SQL = `SELECT ${COLS} FROM map_nodes
  WHERE board_id = ? AND article_id = ? AND pid = ? AND sid IS ? LIMIT 1`
const INBOX_SQL = 'SELECT COUNT(*) AS n FROM map_nodes WHERE board_id = ? AND inbox = 1'
const MARKS_SQL = `SELECT n.pid AS pid, n.sid AS sid, n.id AS node_id, n.board_id AS board_id,
  b.color AS color FROM map_nodes n JOIN boards b ON b.id = n.board_id
  WHERE n.article_id = ? AND n.pid IS NOT NULL ORDER BY n.created_at, n.rowid`

const rowSchema = z.object({
  id: z.string(),
  board_id: z.string(),
  kind: z.nativeEnum(NODE_KIND),
  text: z.string(),
  summary: z.string(),
  color: z.string(),
  article_id: z.string().nullable(),
  pid: z.string().nullable(),
  sid: z.string().nullable(),
  source_id: z.string().nullable(),
  title: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number().nullable(),
  h: z.number().nullable(),
  shape: z.nativeEnum(NODE_SHAPE),
  free: z.number(),
  card_id: z.string().nullable(),
  inbox: z.number(),
  created_at: z.number(),
  updated_at: z.number(),
  parent_id: z.string().nullable(),
  sort_order: z.number(),
  collapsed: z.number(),
  card_title: z.string(),
  note: z.string(),
  tag_color: z.string(),
  is_frame: z.number(),
  extra_json: z.string(),
})

const extrasSchema = z.array(mergedSchema)

const markSchema = z.object({
  pid: z.string(),
  sid: z.string().nullable(),
  node_id: z.string(),
  board_id: z.string(),
  color: z.string(),
})

const countSchema = z.object({ n: z.number() })

type NodeRow = z.infer<typeof rowSchema>

export function insertNode(node: MapNode): void {
  db()
    .prepare(INSERT_SQL)
    .run(_toParams(node))
}

export function updateNode(node: MapNode): void {
  db()
    .prepare(UPDATE_SQL)
    .run(_toParams(node))
}

export function deleteNode(id: string): void {
  db().prepare(DELETE_SQL).run(id)
}

// 卡片被删后，所有画板里指向它的节点都解除关联
export function clearCard(cardId: string, now: number): void {
  db().prepare(UNLINK_SQL).run(now, cardId)
}

export function readNode(boardId: string, id: string): MapNode | null {
  const row = rowSchema.optional().parse(db().prepare(BY_ID_SQL).get(boardId, id))
  return row ? _toNode(row) : null
}

export function readNodes(boardId: string): MapNode[] {
  return z.array(rowSchema).parse(db().prepare(LIST_SQL).all(boardId)).map(_toNode)
}

// 同画板同 anchor（articleId + pid + sid）的已有节点
export function findAnchor(boardId: string, anchor: Anchor): MapNode | null {
  const args = [boardId, anchor.articleId, anchor.pid, anchor.sid ?? null]
  const row = rowSchema.optional().parse(db().prepare(ANCHOR_SQL).get(args))
  return row ? _toNode(row) : null
}

export function countInbox(boardId: string): number {
  return countSchema.parse(db().prepare(INBOX_SQL).get(boardId)).n
}

export function readMarks(articleId: string): ExcerptMark[] {
  const rows = z.array(markSchema).parse(db().prepare(MARKS_SQL).all(articleId))
  return rows.map((row): ExcerptMark => ({
    pid: row.pid,
    sid: row.sid,
    nodeId: row.node_id,
    boardId: row.board_id,
    color: row.color,
  }))
}

function _toParams(node: MapNode): Record<string, string | number | null> {
  return {
    id: node.id,
    boardId: node.boardId,
    kind: node.kind,
    text: node.text,
    summary: node.summary,
    color: node.color,
    ..._anchorCols(node.anchor),
    sourceId: node.sourceId,
    title: node.title,
    x: node.x,
    y: node.y,
    w: node.w,
    h: node.h,
    shape: node.shape,
    free: _bit(node.free),
    cardId: node.cardId,
    inbox: _bit(node.inbox),
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    parentId: node.parentId,
    sortOrder: node.sortOrder,
    collapsed: _bit(node.collapsed),
    cardTitle: node.cardTitle,
    note: node.note,
    tagColor: node.tagColor,
    isFrame: _bit(node.isFrame),
    extraJson: JSON.stringify(node.extras),
  }
}

function _anchorCols(anchor: Anchor | null): Record<string, string | null> {
  return {
    articleId: anchor?.articleId ?? null,
    pid: anchor?.pid ?? null,
    sid: anchor?.sid ?? null,
  }
}

function _bit(flag: boolean): number {
  return flag ? 1 : 0
}

function _toNode(row: NodeRow): MapNode {
  return {
    id: row.id,
    boardId: row.board_id,
    kind: row.kind,
    text: row.text,
    summary: row.summary,
    color: row.color,
    anchor: _toAnchor(row),
    sourceId: row.source_id,
    title: row.title,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    shape: row.shape,
    free: row.free === 1,
    cardId: row.card_id,
    inbox: row.inbox === 1,
    parentId: row.parent_id,
    sortOrder: row.sort_order,
    collapsed: row.collapsed === 1,
    cardTitle: row.card_title,
    note: row.note,
    tagColor: row.tag_color,
    isFrame: row.is_frame === 1,
    extras: _toExtras(row.extra_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// 附加摘录列损坏时按空列表处理，不影响整张画板读取
function _toExtras(json: string): MergedItem[] {
  try {
    const parsed = extrasSchema.safeParse(JSON.parse(json || EMPTY_LIST))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

function _toAnchor(row: NodeRow): Anchor | null {
  if (row.article_id === null || row.pid === null) {
    return null
  }
  const base = { articleId: row.article_id, pid: row.pid }
  return row.sid === null ? base : { ...base, sid: row.sid }
}
