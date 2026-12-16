import { z } from 'zod'
import { db } from '@/infra/db'

export interface SavedConfig {
  readonly url: string
  readonly user: string
  readonly pass: string
  readonly apiPass: string
  readonly lastSync: number | null
  readonly lastError: string
}

export interface ConfigInput {
  readonly url: string
  readonly user: string
  readonly pass?: string
  readonly apiPass?: string
}

const GET_SQL = 'SELECT url, user, pass, api_pass, last_sync, last_error FROM rss_config WHERE id = 1'
const SAVE_SQL = `
INSERT INTO rss_config (id, url, user, pass, api_pass)
VALUES (1, @url, @user, COALESCE(@pass, ''), COALESCE(@apiPass, ''))
ON CONFLICT(id) DO UPDATE SET
  url = excluded.url,
  user = excluded.user,
  pass = COALESCE(@pass, rss_config.pass),
  api_pass = COALESCE(@apiPass, rss_config.api_pass)`
const STATUS_SQL = `
INSERT INTO rss_config (id, last_sync, last_error) VALUES (1, @lastSync, @lastError)
ON CONFLICT(id) DO UPDATE SET
  last_sync = COALESCE(@lastSync, rss_config.last_sync),
  last_error = @lastError`

const rowSchema = z.object({
  url: z.string(),
  user: z.string(),
  pass: z.string(),
  api_pass: z.string(),
  last_sync: z.number().nullable(),
  last_error: z.string(),
})

export function readSaved(): SavedConfig | null {
  const parsed = rowSchema.safeParse(db().prepare(GET_SQL).get())
  if (!parsed.success) {
    return null
  }
  const row = parsed.data
  return {
    url: row.url,
    user: row.user,
    pass: row.pass,
    apiPass: row.api_pass,
    lastSync: row.last_sync,
    lastError: row.last_error,
  }
}

export function writeSaved(input: ConfigInput): void {
  db().prepare(SAVE_SQL).run({
    url: input.url,
    user: input.user,
    pass: input.pass ?? null,
    apiPass: input.apiPass ?? null,
  })
}

export function writeStatus(lastSync: number | null, lastError: string): void {
  db().prepare(STATUS_SQL).run({ lastSync, lastError })
}
