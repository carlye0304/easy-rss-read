import { z } from 'zod'
import { db } from '@/infra/db'

const PING_SQL = 'SELECT 1 AS alive'
const ALIVE_VAL = 1

const pingRowSchema = z.strictObject({
  alive: z.literal(ALIVE_VAL),
})

export function probeSqlite(): boolean {
  const row = db().prepare(PING_SQL).get()
  return pingRowSchema.safeParse(row).success
}
