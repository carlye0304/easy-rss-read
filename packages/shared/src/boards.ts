import { z } from 'zod'
import { EDGE_KIND, NODE_KIND } from './domain/anchor'
import { anchorSchema } from './feeds'
import { cardSchema } from './cards'

const ID_MAX = 160
const NAME_MAX = 80
const COLOR_MAX = 16
const TEXT_MAX = 4000
const COORD_MAX = 1_000_000

const coordSchema = z.number().min(-COORD_MAX).max(COORD_MAX)

export const boardSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  nodeCount: z.number().int().nonnegative(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export type Board = z.infer<typeof boardSchema>

export const boardListSchema = z.object({
  boards: z.array(boardSchema),
  currentId: z.string(),
})

export type BoardList = z.infer<typeof boardListSchema>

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
  cardId: z.string().nullable(),
  inbox: z.boolean(),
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
})

export type MapEdge = z.infer<typeof mapEdgeSchema>

export const boardViewSchema = z.object({
  board: boardSchema,
  nodes: z.array(mapNodeSchema),
  edges: z.array(mapEdgeSchema),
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
  parentId: z.string().trim().min(1).max(ID_MAX).optional(),
  x: coordSchema.optional(),
  y: coordSchema.optional(),
})

export type NodeIn = z.infer<typeof nodeInSchema>

export const nodeEditSchema = z.strictObject({
  text: z.string().trim().max(TEXT_MAX).optional(),
  summary: z.string().trim().max(TEXT_MAX).optional(),
  color: z.string().trim().max(COLOR_MAX).optional(),
  x: coordSchema.optional(),
  y: coordSchema.optional(),
  inbox: z.boolean().optional(),
})

export type NodeEdit = z.infer<typeof nodeEditSchema>

export const edgeInSchema = z.strictObject({
  from: z.string().trim().min(1).max(ID_MAX),
  to: z.string().trim().min(1).max(ID_MAX),
  kind: z.nativeEnum(EDGE_KIND).optional(),
})

export type EdgeIn = z.infer<typeof edgeInSchema>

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
