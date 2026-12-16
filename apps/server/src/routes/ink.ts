import { Hono } from 'hono'
import { INK_SCOPE, strokeInSchema } from '@easy-rss/shared'
import type { InkScope } from '@easy-rss/shared'
import { addStroke, dropStroke, getStrokes } from '@/domains/boards/application/ink'
import { boardIdOf } from '@/flows/boards'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'
import { readBody, readId } from '@/routes/body'

const SCOPE_PARAM = 'scope'
const ID_PARAM = 'id'
const STROKE_PARAM = 'strokeId'

export const inkRoutes = new Hono()

inkRoutes.get('/ink/:scope/:id', (ctx) => {
  const scope = _inkScope(readId(ctx, SCOPE_PARAM))
  const id = _inkTarget(scope, readId(ctx, ID_PARAM), Date.now())
  return ctx.json(getStrokes(scope, id))
})

inkRoutes.post('/ink/:scope/:id', async (ctx) => {
  const scope = _inkScope(readId(ctx, SCOPE_PARAM))
  const now = Date.now()
  const id = _inkTarget(scope, readId(ctx, ID_PARAM), now)
  const input = await readBody(ctx, strokeInSchema)
  return ctx.json(addStroke(scope, id, input, now))
})

inkRoutes.delete('/ink/:scope/:id/:strokeId', (ctx) => {
  const scope = _inkScope(readId(ctx, SCOPE_PARAM))
  const id = _inkTarget(scope, readId(ctx, ID_PARAM), Date.now())
  return ctx.json(dropStroke(scope, id, readId(ctx, STROKE_PARAM)))
})

function _inkScope(raw: string): InkScope {
  if (raw === INK_SCOPE.BOARD || raw === INK_SCOPE.ARTICLE) {
    return raw
  }
  return fail(ERR_CODE.BAD_INPUT, 'Invalid ink scope', HTTP_STATUS.BAD_INPUT)
}

function _inkTarget(scope: InkScope, rawId: string, now: number): string {
  return scope === INK_SCOPE.BOARD ? boardIdOf(rawId, now) : rawId
}
