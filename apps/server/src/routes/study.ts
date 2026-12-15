import { Hono } from 'hono'
import {
  aiPatchSchema,
  cardInSchema,
  cardQuerySchema,
  cleanInSchema,
  lookupInSchema,
  probeInSchema,
  reviewInSchema,
  transInSchema,
} from '@easy-rss/shared'
import { getAiConfig, saveAiConfig, testAiChannel } from '@/domains/ai/application/ai-config'
import { getCard } from '@/domains/cards/application/cards'
import { reviewCard, undoReview } from '@/domains/cards/application/review'
import { makeCard, removeCard, removeTarget } from '@/flows/make-card'
import { cleanFor, lookupFor, translateFor } from '@/flows/reading'
import { cardPeek, deckCards } from '@/flows/review-deck'
import { readBody, readId, readQuery } from '@/routes/body'

const ID_PARAM = 'id'
const LEMMA_PARAM = 'lemma'

export const studyRoutes = new Hono()

studyRoutes.get('/ai/config', (ctx) => ctx.json(getAiConfig()))

studyRoutes.post('/ai/config', async (ctx) => {
  const input = await readBody(ctx, aiPatchSchema)
  return ctx.json(saveAiConfig(input, Date.now()))
})

studyRoutes.post('/ai/test', async (ctx) => {
  const input = await readBody(ctx, probeInSchema)
  return ctx.json(await testAiChannel(input.channel))
})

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
  return ctx.json(deckCards(readQuery(ctx, cardQuerySchema), Date.now()))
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

studyRoutes.post('/cards/:id/undo', (ctx) => ctx.json(undoReview(readId(ctx, ID_PARAM), Date.now())))

studyRoutes.get('/cards/:id/context', (ctx) => ctx.json(cardPeek(readId(ctx, ID_PARAM), Date.now())))

studyRoutes.delete('/cards/:id', (ctx) => ctx.json(removeCard(readId(ctx, ID_PARAM), Date.now())))

studyRoutes.delete('/cards/:id/targets/:lemma', (ctx) => {
  const id = readId(ctx, ID_PARAM)
  return ctx.json(removeTarget(id, readId(ctx, LEMMA_PARAM), Date.now()))
})
