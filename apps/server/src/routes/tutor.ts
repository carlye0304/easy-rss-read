import { Hono } from 'hono'
import {
  branchInSchema,
  checkInSchema,
  foldInSchema,
  memEditSchema,
  stepEditSchema,
  tutorChatSchema,
  tutorPlanSchema,
  tutorInitSchema,
} from '@easy-rss/shared'
import {
  chatTutor,
  checkCanvas,
  compactTutor,
  editTutorMem,
  foldTopicBranch,
  getTutorView,
  nextTopicStep,
  openTopicBranch,
  planTopic,
  promTopicBranch,
  resetTutorChat,
  startTopic,
  toggleTutorStep,
} from '@/flows/tutor'
import { readBody, readId } from '@/routes/body'

const ID_PARAM = 'id'
const STEP_PARAM = 'stepId'
const BR_PARAM = 'branchId'

export const tutorRoutes = new Hono()

tutorRoutes.post('/tutor/start', async (ctx) => {
  const input = await readBody(ctx, tutorInitSchema)
  return ctx.json(await startTopic(input, Date.now()))
})

tutorRoutes.get('/boards/:id/tutor', (ctx) =>
  ctx.json(getTutorView(readId(ctx, ID_PARAM), Date.now())),
)

tutorRoutes.post('/boards/:id/tutor/chat', async (ctx) => {
  const input = await readBody(ctx, tutorChatSchema)
  return ctx.json(await chatTutor(readId(ctx, ID_PARAM), input, Date.now()))
})

tutorRoutes.post('/boards/:id/tutor/curate', async (ctx) => {
  const input = await readBody(ctx, tutorPlanSchema)
  return ctx.json(await planTopic(readId(ctx, ID_PARAM), input, Date.now()))
})

tutorRoutes.post('/boards/:id/tutor/next', async (ctx) =>
  ctx.json(await nextTopicStep(readId(ctx, ID_PARAM), Date.now())),
)

tutorRoutes.patch('/boards/:id/tutor/memory', async (ctx) => {
  const input = await readBody(ctx, memEditSchema)
  return ctx.json(editTutorMem(readId(ctx, ID_PARAM), input, Date.now()))
})

tutorRoutes.patch('/boards/:id/tutor/steps/:stepId', async (ctx) => {
  const input = await readBody(ctx, stepEditSchema)
  return ctx.json(toggleTutorStep(readId(ctx, ID_PARAM), readId(ctx, STEP_PARAM), input, Date.now()))
})

tutorRoutes.post('/boards/:id/tutor/compact', async (ctx) =>
  ctx.json(await compactTutor(readId(ctx, ID_PARAM), Date.now())),
)

tutorRoutes.post('/boards/:id/tutor/new-chat', async (ctx) =>
  ctx.json(await resetTutorChat(readId(ctx, ID_PARAM), Date.now())),
)

tutorRoutes.post('/boards/:id/tutor/branches', async (ctx) => {
  const input = await readBody(ctx, branchInSchema)
  return ctx.json(openTopicBranch(readId(ctx, ID_PARAM), input, Date.now()))
})

tutorRoutes.post('/boards/:id/tutor/branches/:branchId/fold', async (ctx) => {
  const input = await readBody(ctx, foldInSchema)
  return ctx.json(await foldTopicBranch(readId(ctx, ID_PARAM), readId(ctx, BR_PARAM), input, Date.now()))
})

tutorRoutes.post('/boards/:id/tutor/branches/:branchId/promote', async (ctx) =>
  ctx.json(await promTopicBranch(readId(ctx, ID_PARAM), readId(ctx, BR_PARAM), Date.now())),
)

tutorRoutes.post('/boards/:id/tutor/canvas-check', async (ctx) => {
  const input = await readBody(ctx, checkInSchema)
  return ctx.json(await checkCanvas(readId(ctx, ID_PARAM), input, Date.now()))
})
