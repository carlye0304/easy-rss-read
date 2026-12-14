import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Hono } from 'hono'
import { readEnv } from '@/config/env'
import { log } from '@/infra/logger'

const ANY_PATH = '*'
const INDEX_FILE = 'index.html'
const CWD_DIST = '../web/dist'
const ROOT_DIST = 'apps/web/dist'
const MODULE_DIST = '../../web/dist'

export function mountWeb(app: Hono): void {
  const root = _webRoot()
  if (!root) {
    return
  }
  log.info('web_static_mounted', { root })
  app.use(ANY_PATH, serveStatic({ root }))
  app.get(ANY_PATH, serveStatic({ path: path.join(root, INDEX_FILE) }))
}

function _webRoot(): string | null {
  const moduleDir = path.dirname(url.fileURLToPath(import.meta.url))
  const candidates = [
    readEnv().webDist,
    path.resolve(process.cwd(), CWD_DIST),
    path.resolve(process.cwd(), ROOT_DIST),
    path.resolve(moduleDir, MODULE_DIST),
  ]
  const found = candidates.find((dir) => dir && fs.existsSync(path.join(dir, INDEX_FILE)))
  return found ? path.resolve(found) : null
}
