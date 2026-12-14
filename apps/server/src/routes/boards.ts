import { Hono } from 'hono'
import { boardEditSchema, boardInSchema, edgeInSchema, nodeEditSchema, nodeInSchema } from '@easy-rss/shared'
import { editBoard, getBoard, layoutBoard } from '@/domains/boards/application/boards'
import { addEdge, dropEdge, dropNode, editNode } from '@/domains/boards/application/nodes'
import { addExcerpt, boardIdOf, boardsFor, openBoard } from '@/flows/boards'
import { nodeToCard } from '@/flows/make-card'
import { readBody, readId } from '@/routes/body'

const ID_PARAM = 'id'
const NODE_PARAM = 'nodeId'
const EDGE_PARAM = 'edgeId'

export const boardRoutes = new Hono()

boardRoutes.get('/boards', (ctx) => ctx.json(boardsFor(Date.now())))

boardRoutes.post('/boards', async (ctx) => {
  const input = await readBody(ctx, boardInSchema)
  return ctx.json(openBoard(input, Date.now()))
})

boardRoutes.get('/boards/:id', (ctx) => {
  const now = Date.now()
  return ctx.json(getBoard(boardIdOf(readId(ctx, ID_PARAM), now)))
})

boardRoutes.patch('/boards/:id', async (ctx) => {
  const input = await readBody(ctx, boardEditSchema)
  const now = Date.now()
  return ctx.json(editBoard(boardIdOf(readId(ctx, ID_PARAM), now), input, now))
})

boardRoutes.post('/boards/:id/layout', (ctx) => {
  const now = Date.now()
  return ctx.json(layoutBoard(boardIdOf(readId(ctx, ID_PARAM), now), now))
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
  return ctx.json(dropNode(boardId, readId(ctx, NODE_PARAM), now))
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

boardRoutes.delete('/boards/:id/edges/:edgeId', (ctx) => {
  const now = Date.now()
  const boardId = boardIdOf(readId(ctx, ID_PARAM), now)
  return ctx.json(dropEdge(boardId, readId(ctx, EDGE_PARAM), now))
})
