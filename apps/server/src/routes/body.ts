import { z } from 'zod'
import type { Context } from 'hono'
import { ERR_CODE, HTTP_STATUS, fail } from '@/infra/errors'

const ID_MAX = 160

const idSchema = z.string().trim().min(1).max(ID_MAX)

export async function readBody<S extends z.ZodTypeAny>(ctx: Context, schema: S): Promise<z.infer<S>> {
  const text = await ctx.req.text()
  if (!text.trim()) {
    return schema.parse({})
  }
  try {
    const raw: unknown = JSON.parse(text)
    return schema.parse(raw)
  } catch (cause) {
    if (cause instanceof SyntaxError) {
      fail(ERR_CODE.BAD_INPUT, 'Body is not valid JSON', HTTP_STATUS.BAD_INPUT)
    }
    throw cause
  }
}

export function readQuery<S extends z.ZodTypeAny>(ctx: Context, schema: S): z.infer<S> {
  return schema.parse(ctx.req.query())
}

export function readId(ctx: Context, name: string): string {
  return idSchema.parse(ctx.req.param(name))
}
