import { z } from 'zod'
import { EDGE_KIND, GROUP_MODE, INK_SCOPE, INK_TOOL, NODE_KIND, NODE_SHAPE } from './domain/anchor'
import { anchorSchema } from './feeds'
import { cardSchema } from './cards'

const ID_MAX = 160
const NAME_MAX = 80
const COLOR_MAX = 24
const TEXT_MAX = 4000
const COORD_MAX = 1_000_000
const SIZE_MIN = 44
const SIZE_MAX = 2400
const ORDER_MAX = 100_000
const PICK_MIN = 2
const PICK_MAX = 500
const STROKE_W_MAX = 48
const PTS_MAX = 8000

const coordSchema = z.number().min(-COORD_MAX).max(COORD_MAX)
const sizeSchema = z.number().min(SIZE_MIN).max(SIZE_MAX)
const idSchema = z.string().trim().min(1).max(ID_MAX)
const orderSchema = z.number().int().min(0).max(ORDER_MAX)
const pickSchema = z.array(idSchema).min(PICK_MIN).max(PICK_MAX)

// 书架封面卡上叠放展示的文章缩略
export const boardPeekSchema = z.object({
  id: z.string(),
  title: z.string(),
  color: z.string(),
})

export type BoardPeek = z.infer<typeof boardPeekSchema>

export const boardSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  nodeCount: z.number().int().nonnegative(),
  artCount: z.number().int().nonnegative(),
  previewArts: z.array(boardPeekSchema).optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export type Board = z.infer<typeof boardSchema>

export const boardListSchema = z.object({
  boards: z.array(boardSchema),
  currentId: z.string(),
})

export type BoardList = z.infer<typeof boardListSchema>

// 学习集已收入的文章；count = 该文在本画板里的摘录数（含合并进其他卡片的附加摘录）
export const boardArtSchema = z.object({
  id: z.string(),
  title: z.string(),
  feedTitle: z.string(),
  color: z.string(),
  count: z.number().int().nonnegative(),
  addedAt: z.number().int(),
})

export type BoardArt = z.infer<typeof boardArtSchema>

// 合并卡片后保留下来的跨篇摘录，各自带回跳位置与来源色
export const mergedSchema = z.object({
  text: z.string(),
  anchor: anchorSchema.nullable(),
  title: z.string(),
  color: z.string(),
})

export type MergedItem = z.infer<typeof mergedSchema>

export const mapNodeSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  kind: z.nativeEnum(NODE_KIND),
  text: z.string(),
  summary: z.string(),
  color: z.string(),
  anchor: anchorSchema.nullable(),
  sourceId: z.string().nullable(),
  title: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number().nullable(),
  h: z.number().nullable(),
  shape: z.nativeEnum(NODE_SHAPE),
  free: z.boolean(),
  cardId: z.string().nullable(),
  inbox: z.boolean(),
  parentId: z.string().nullable(),
  sortOrder: z.number().int(),
  collapsed: z.boolean(),
  cardTitle: z.string(),
  note: z.string(),
  tagColor: z.string(),
  isFrame: z.boolean(),
  extras: z.array(mergedSchema),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export type MapNode = z.infer<typeof mapNodeSchema>

export const mapEdgeSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  from: z.string(),
  to: z.string(),
  kind: z.nativeEnum(EDGE_KIND),
  label: z.string(),
})

export type MapEdge = z.infer<typeof mapEdgeSchema>

export const boardViewSchema = z.object({
  board: boardSchema,
  nodes: z.array(mapNodeSchema),
  edges: z.array(mapEdgeSchema),
  articles: z.array(boardArtSchema),
})

export type BoardView = z.infer<typeof boardViewSchema>

export const boardInSchema = z.strictObject({
  name: z.string().trim().max(NAME_MAX).optional(),
  color: z.string().trim().max(COLOR_MAX).optional(),
})

export type BoardIn = z.infer<typeof boardInSchema>

export const boardEditSchema = z.strictObject({
  name: z.string().trim().max(NAME_MAX).optional(),
  color: z.string().trim().max(COLOR_MAX).optional(),
})

export type BoardEdit = z.infer<typeof boardEditSchema>

export const nodeInSchema = z.strictObject({
  kind: z.nativeEnum(NODE_KIND).optional(),
  text: z.string().trim().max(TEXT_MAX).optional(),
  summary: z.string().trim().max(TEXT_MAX).optional(),
  anchor: anchorSchema.optional(),
  parentId: idSchema.optional(),
  sortOrder: orderSchema.optional(),
  cardTitle: z.string().trim().max(NAME_MAX).optional(),
  note: z.string().trim().max(TEXT_MAX).optional(),
  tagColor: z.string().trim().max(COLOR_MAX).optional(),
  isFrame: z.boolean().optional(),
  x: coordSchema.optional(),
  y: coordSchema.optional(),
  w: sizeSchema.optional(),
  h: sizeSchema.optional(),
  shape: z.nativeEnum(NODE_SHAPE).optional(),
  free: z.boolean().optional(),
})

export type NodeIn = z.infer<typeof nodeInSchema>

export const nodeEditSchema = z.strictObject({
  text: z.string().trim().max(TEXT_MAX).optional(),
  summary: z.string().trim().max(TEXT_MAX).optional(),
  color: z.string().trim().max(COLOR_MAX).optional(),
  x: coordSchema.optional(),
  y: coordSchema.optional(),
  w: sizeSchema.nullable().optional(),
  h: sizeSchema.nullable().optional(),
  shape: z.nativeEnum(NODE_SHAPE).optional(),
  free: z.boolean().optional(),
  inbox: z.boolean().optional(),
  cardTitle: z.string().trim().max(NAME_MAX).optional(),
  note: z.string().trim().max(TEXT_MAX).optional(),
  tagColor: z.string().trim().max(COLOR_MAX).optional(),
  collapsed: z.boolean().optional(),
  isFrame: z.boolean().optional(),
  parentId: idSchema.nullable().optional(),
  sortOrder: orderSchema.optional(),
})

export type NodeEdit = z.infer<typeof nodeEditSchema>

export const edgeInSchema = z.strictObject({
  from: idSchema,
  to: idSchema,
  kind: z.nativeEnum(EDGE_KIND).optional(),
  label: z.string().trim().max(NAME_MAX).optional(),
})

export type EdgeIn = z.infer<typeof edgeInSchema>

export const edgeEditSchema = z.strictObject({
  label: z.string().trim().max(NAME_MAX),
})

export type EdgeEdit = z.infer<typeof edgeEditSchema>

export const artInSchema = z.strictObject({
  articleId: idSchema,
})

export type BoardArtIn = z.infer<typeof artInSchema>

// parentId = null 表示移成根节点；index 省略 = 排到新兄弟末尾
export const moveInSchema = z.strictObject({
  parentId: idSchema.nullable(),
  index: orderSchema.optional(),
})

export type NodeMoveIn = z.infer<typeof moveInSchema>

export const groupInSchema = z.strictObject({
  nodeIds: pickSchema,
  title: z.string().trim().max(NAME_MAX).optional(),
  isFrame: z.boolean().optional(),
  tagColor: z.string().trim().max(COLOR_MAX).optional(),
})

export type GroupIn = z.infer<typeof groupInSchema>

// targetId 省略 = 合并到 nodeIds 第一个节点
export const mergeInSchema = z.strictObject({
  nodeIds: pickSchema,
  targetId: idSchema.optional(),
})

export type MergeIn = z.infer<typeof mergeInSchema>

export const autoGroupSchema = z.strictObject({
  mode: z.nativeEnum(GROUP_MODE),
})

export type AutoGroupIn = z.infer<typeof autoGroupSchema>

export const nodeSavedSchema = z.object({
  board: boardSchema,
  node: mapNodeSchema,
  edge: mapEdgeSchema.nullable(),
})

export type NodeSaved = z.infer<typeof nodeSavedSchema>

export const nodeCardSchema = z.object({
  node: mapNodeSchema,
  card: cardSchema,
  merged: z.boolean(),
})

export type NodeCard = z.infer<typeof nodeCardSchema>

// 手绘压感笔迹点：[x, y, pressure]（0..1）
export const strokePtSchema = z.tuple([z.number(), z.number(), z.number()])

export type StrokePt = z.infer<typeof strokePtSchema>

export const strokeSchema = z.object({
  id: z.string(),
  scope: z.nativeEnum(INK_SCOPE),
  scopeId: z.string(),
  tool: z.nativeEnum(INK_TOOL),
  color: z.string(),
  width: z.number(),
  points: z.array(strokePtSchema),
  createdAt: z.number().int(),
})

export type InkStroke = z.infer<typeof strokeSchema>

export const strokeInSchema = z.strictObject({
  tool: z.nativeEnum(INK_TOOL),
  color: z.string().trim().min(1).max(COLOR_MAX),
  width: z.number().min(1).max(STROKE_W_MAX),
  points: z.array(strokePtSchema).min(1).max(PTS_MAX),
})

export type InkStrokeIn = z.infer<typeof strokeInSchema>

export const inkListSchema = z.object({
  strokes: z.array(strokeSchema),
})

export type InkList = z.infer<typeof inkListSchema>
