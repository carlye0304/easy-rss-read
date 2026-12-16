import { Hono } from 'hono'
import {
  autoGroupSchema,
  artInSchema,
  boardEditSchema,
  boardInSchema,
  edgeEditSchema,
  edgeInSchema,
  groupInSchema,
  mergeInSchema,
  nodeEditSchema,
  nodeInSchema,
  moveInSchema,
} from '@easy-rss/shared'
import { editBoard, getBoard, layoutBoard } from '@/domains/boards/application/boards'
import { autoGroup, groupNodes } from '@/domains/boards/application/groups'
import { mergeNodes } from '@/domains/boards/application/merge'
import { addEdge, dropEdge, dropNode, editEdge, moveNode } from '@/domains/boards/application/moves'
import { editNode } from '@/domains/boards/application/nodes'
import { addExcerpt, boardIdOf, boardsFor, openBoard } from '@/flows/boards'
import { nodeToCard } from '@/flows/make-card'
import { addStudyArt, dropStudyArt, studyView } from '@/flows/study-set'
import { readBody, readId } from '@/routes/body'

const ID_PARAM = 'id'
const NODE_PARAM = 'nodeId'
const EDGE_PARAM = 'edgeId'
const ART_PARAM = 'articleId'

export const boardRoutes = new Hono()

boardRoutes.get('/boards', (ctx) => ctx.json(boardsFor(Date.now())))

boardRoutes.post('/boards', async (ctx) => {
  const input = await readBody(ctx, boardInSchema)
  return ctx.json(openBoard(input, Date.now()))
})

boardRoutes.get('/boards/:id', (ctx) => {
  const now = Date.now()
  return ctx.json(studyView(getBoard(boardIdOf(readId(ctx, ID_PARAM), now))))
})

boardRoutes.patch('/boards/:id', async (ctx) => {
  const input = await readBody(ctx, boardEditSchema)
  const now = Date.now()
  return ctx.json(editBoard(boardIdOf(readId(ctx, ID_PARAM), now), input, now))
})

boardRoutes.post('/boards/:id/layout', (ctx) => {
  const now = Date.now()
  return ctx.json(studyView(layoutBoard(boardIdOf(readId(ctx, ID_PARAM), now), now)))
})

boardRoutes.post('/boards/:id/articles', async (ctx) => {
  const input = await readBody(ctx, artInSchema)
  const now = Date.now()
  return ctx.json(addStudyArt(boardIdOf(readId(ctx, ID_PARAM), now), input.articleId, now))
})

boardRoutes.delete('/boards/:id/articles/:articleId', (ctx) => {
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(dropStudyArt(boardId, readId(ctx, ART_PARAM), now))
})

boardRoutes.post('/boards/:id/group', async (ctx) => {
  const input = await readBody(ctx, groupInSchema)
  const now = Date.now()
  return ctx.json(studyView(groupNodes(boardIdOf(readId(ctx, ID_PARAM), now), input, now)))
})

boardRoutes.post('/boards/:id/merge', async (ctx) => {
  const input = await readBody(ctx, mergeInSchema)
  const now = Date.now()
  return ctx.json(studyView(mergeNodes(boardIdOf(readId(ctx, ID_PARAM), now), input, now)))
})

// mode 目前只有 article（按来源文章归组）
boardRoutes.post('/boards/:id/auto-group', async (ctx) => {
  await readBody(ctx, autoGroupSchema)
  const now = Date.now()
  return ctx.json(studyView(autoGroup(boardIdOf(readId(ctx, ID_PARAM), now), now)))
})

boardRoutes.post('/boards/:id/nodes', async (ctx) => {
  const input = await readBody(ctx, nodeInSchema)
  return ctx.json(addExcerpt(readId(ctx, ID_PARAM), input, Date.now()))
})

boardRoutes.patch('/boards/:id/nodes/:nodeId', async (ctx) => {
  const input = await readBody(ctx, nodeEditSchema)
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(editNode(boardId, readId(ctx, NODE_PARAM), input, now))
})

boardRoutes.delete('/boards/:id/nodes/:nodeId', (ctx) => {
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(studyView(dropNode(boardId, readId(ctx, NODE_PARAM), now)))
})

boardRoutes.post('/boards/:id/nodes/:nodeId/move', async (ctx) => {
  const input = await readBody(ctx, moveInSchema)
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(studyView(moveNode(boardId, readId(ctx, NODE_PARAM), input, now)))
})

boardRoutes.post('/boards/:id/nodes/:nodeId/to-card', async (ctx) => {
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(await nodeToCard(boardId, readId(ctx, NODE_PARAM), now))
})

boardRoutes.post('/boards/:id/edges', async (ctx) => {
  const input = await readBody(ctx, edgeInSchema)
  const now = Date.now()
  return ctx.json(addEdge(boardIdOf(readId(ctx, ID_PARAM), now), input, now))
})

boardRoutes.patch('/boards/:id/edges/:edgeId', async (ctx) => {
  const input = await readBody(ctx, edgeEditSchema)
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(studyView(editEdge(boardId, readId(ctx, EDGE_PARAM), input.label, now)))
})

boardRoutes.delete('/boards/:id/edges/:edgeId', (ctx) => {
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(studyView(dropEdge(boardId, readId(ctx, EDGE_PARAM), now)))
})
