import { serve } from '@hono/node-server'
import { createApp } from '@/app'
import { readEnv } from '@/config/env'
import { closeDb } from '@/infra/db'
import { log } from '@/infra/logger'

const SIGINT_EVENT = 'SIGINT'
const SIGTERM_EVENT = 'SIGTERM'

const env = readEnv()
const app = createApp()

const server = serve(
  {
    fetch: app.fetch,
    port: env.port,
  },
  (info) => {
    log.info('server_listening', { port: info.port })
  },
)

function _shutdown(): void {
  log.info('server_stopping')
  server.close()
  closeDb()
}

process.on(SIGINT_EVENT, _shutdown)
process.on(SIGTERM_EVENT, _shutdown)
