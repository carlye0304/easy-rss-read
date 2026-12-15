import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { ZodError } from 'zod'
import { ERR_CODE, HTTP_STATUS, fail, isAppError } from '@/infra/errors'
import { log } from '@/infra/logger'
import { boardRoutes } from '@/routes/boards'
import { feedRoutes } from '@/routes/feeds'
import { healthRoutes } from '@/routes/health'
import { inkRoutes } from '@/routes/ink'
import { studyRoutes } from '@/routes/study'
import { tutorRoutes } from '@/routes/tutor'
import { mountWeb } from '@/routes/web'

const API_BASE = '/api'
const API_ALL = '/api/*'
const SERVER_ERR_HTTP = 500
const SYS_ERR_CODE = 'INTERNAL_ERROR'
const SYS_ERR_MSG = 'Unexpected server failure'
const PATH_JOIN = '.'
const ISSUE_JOIN = '; '

export function createApp(): Hono {
  const app = new Hono()

  app.route(API_BASE, healthRoutes)
  app.route(API_BASE, feedRoutes)
  app.route(API_BASE, studyRoutes)
  app.route(API_BASE, boardRoutes)
  app.route(API_BASE, inkRoutes)
  app.route(API_BASE, tutorRoutes)
  app.all(API_ALL, () => {
    fail(ERR_CODE.NOT_FOUND, 'Route not found', HTTP_STATUS.NOT_FOUND)
  })
  mountWeb(app)

  app.notFound(() => {
    fail(ERR_CODE.NOT_FOUND, 'Route not found', HTTP_STATUS.NOT_FOUND)
  })

  app.onError((cause, ctx) => {
    if (isAppError(cause)) {
      log.warn('request_rejected', { code: cause.code, status: cause.status })
      return ctx.json(
        { code: cause.code, message: cause.message },
        cause.status as ContentfulStatusCode,
      )
    }
    if (cause instanceof ZodError) {
      return ctx.json({ code: ERR_CODE.BAD_INPUT, message: _zodText(cause) }, HTTP_STATUS.BAD_INPUT)
    }
    log.error('unhandled_error', { detail: cause.message })
    return ctx.json({ code: SYS_ERR_CODE, message: SYS_ERR_MSG }, SERVER_ERR_HTTP)
  })

  return app
}

function _zodText(cause: ZodError): string {
  return cause.issues
    .map((issue) => `${issue.path.join(PATH_JOIN)}: ${issue.message}`)
    .join(ISSUE_JOIN)
}
