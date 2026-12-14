import { Hono } from 'hono'
import { cardInSchema, cardQuerySchema, cleanInSchema, lookupInSchema, reviewInSchema, transInSchema } from '@easy-rss/shared'
import { getCard, listCards } from '@/domains/cards/application/cards'
import { reviewCard } from '@/domains/cards/application/review'
import { makeCard, removeCard, removeTarget } from '@/flows/make-card'
import { cleanFor, lookupFor, translateFor } from '@/flows/reading'
import { readBody, readId, readQuery } from '@/routes/body'

const ID_PARAM = 'id'
const LEMMA_PARAM = 'lemma'
const DUE_FLAG = '1'
const CARD_LIMIT = 200

export const studyRoutes = new Hono()

studyRoutes.post('/ai/clean', async (ctx) => {
  const input = await readBody(ctx, cleanInSchema)
  return ctx.json(await cleanFor(input.articleId, input.force ?? false))
})

studyRoutes.post('/ai/translate', async (ctx) => {
  const input = await readBody(ctx, transInSchema)
  return ctx.json(await translateFor(input))
})

studyRoutes.post('/ai/lookup', async (ctx) => {
  const input = await readBody(ctx, lookupInSchema)
  return ctx.json(await lookupFor(input, Date.now()))
})

studyRoutes.get('/cards', (ctx) => {
  const query = readQuery(ctx, cardQuerySchema)
  const limit = query.limit ? Number(query.limit) : CARD_LIMIT
  return ctx.json(listCards({ due: query.due === DUE_FLAG, limit, now: Date.now() }))
})

studyRoutes.post('/cards', async (ctx) => {
  const input = await readBody(ctx, cardInSchema)
  return ctx.json(await makeCard(input, Date.now()))
})

studyRoutes.get('/cards/:id', (ctx) => ctx.json(getCard(readId(ctx, ID_PARAM), Date.now())))

studyRoutes.post('/cards/:id/review', async (ctx) => {
  const input = await readBody(ctx, reviewInSchema)
  return ctx.json(reviewCard(readId(ctx, ID_PARAM), input.grade, Date.now()))
})

studyRoutes.delete('/cards/:id', (ctx) => ctx.json(removeCard(readId(ctx, ID_PARAM), Date.now())))

studyRoutes.delete('/cards/:id/targets/:lemma', (ctx) => {
  const id = readId(ctx, ID_PARAM)
  return ctx.json(removeTarget(id, readId(ctx, LEMMA_PARAM), Date.now()))
})
