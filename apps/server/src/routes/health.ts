import { HEALTH_STATE } from '@easy-rss/shared'
import { Hono } from 'hono'
import { checkHealth } from '@/domains/feeds/application/check-health'

const OK_HTTP = 200
const DEGRADED_HTTP = 503
const HEALTH_ROUTE = '/health'

export const healthRoutes = new Hono()

healthRoutes.get(HEALTH_ROUTE, (ctx) => {
  const info = checkHealth(Date.now())
  const code = info.status === HEALTH_STATE.OK ? OK_HTTP : DEGRADED_HTTP
  return ctx.json(info, code)
})
