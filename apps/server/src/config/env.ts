import { z } from 'zod'

const DEFAULT_PORT = 8787
const MIN_PORT = 1
const MAX_PORT = 65535
const MAX_PATH_LEN = 512
const MAX_URL_LEN = 512
const MAX_TEXT_LEN = 256
const DEFAULT_DB = './data/easy-rss.db'
const DEFAULT_RSS = 'https://rss.spiralpuff.com'
const DEFAULT_MODEL = 'gpt-4o-mini'
const DEFAULT_SEARCH = 'https://api.deepseek.com'

const ENV_NAMES = Object.freeze({
  dbPath: 'DB_PATH',
  rssUrl: 'FRESHRSS_URL',
  rssUser: 'FRESHRSS_USER',
  rssPass: 'FRESHRSS_PASS',
  rssApiPass: 'FRESHRSS_API_PASS',
  aiBase: 'AI_BASE_URL',
  aiKey: 'AI_API_KEY',
  aiModel: 'AI_MODEL',
  searchBase: 'SEARCH_BASE_URL',
  searchKey: 'SEARCH_API_KEY',
  tutorBase: 'TUTOR_BASE_URL',
  tutorKey: 'TUTOR_API_KEY',
  tutorModel: 'TUTOR_MODEL',
  workerBase: 'WORKER_BASE_URL',
  workerKey: 'WORKER_API_KEY',
  workerModel: 'WORKER_MODEL',
  webDist: 'WEB_DIST',
} as const)

type EnvKey = keyof typeof ENV_NAMES

const ENV_DEFAULTS: Readonly<Partial<Record<EnvKey, string>>> = Object.freeze({
  dbPath: DEFAULT_DB,
  rssUrl: DEFAULT_RSS,
  aiModel: DEFAULT_MODEL,
  searchBase: DEFAULT_SEARCH,
})

const envSchema = z.strictObject({
  port: z.number().int().min(MIN_PORT).max(MAX_PORT),
  dbPath: z.string().trim().min(1).max(MAX_PATH_LEN),
  rssUrl: z.string().trim().min(1).max(MAX_URL_LEN),
  rssUser: z.string().trim().max(MAX_TEXT_LEN),
  rssPass: z.string().max(MAX_TEXT_LEN),
  rssApiPass: z.string().max(MAX_TEXT_LEN),
  aiBase: z.string().trim().max(MAX_URL_LEN),
  aiKey: z.string().trim().max(MAX_TEXT_LEN),
  aiModel: z.string().trim().min(1).max(MAX_TEXT_LEN),
  searchBase: z.string().trim().max(MAX_URL_LEN),
  searchKey: z.string().trim().max(MAX_TEXT_LEN),
  tutorBase: z.string().trim().max(MAX_URL_LEN),
  tutorKey: z.string().trim().max(MAX_TEXT_LEN),
  tutorModel: z.string().trim().max(MAX_TEXT_LEN),
  workerBase: z.string().trim().max(MAX_URL_LEN),
  workerKey: z.string().trim().max(MAX_TEXT_LEN),
  workerModel: z.string().trim().max(MAX_TEXT_LEN),
  webDist: z.string().trim().max(MAX_PATH_LEN),
})

export type ServerEnv = z.infer<typeof envSchema>

export interface AiOverride {
  readonly aiBase?: string
  readonly aiKey?: string
  readonly aiModel?: string
  readonly searchBase?: string
  readonly searchKey?: string
  readonly tutorBase?: string
  readonly tutorKey?: string
  readonly tutorModel?: string
  readonly workerBase?: string
  readonly workerKey?: string
  readonly workerModel?: string
}

let runtimeAi: AiOverride | null = null

export function setAiOverride(next: AiOverride | null): void {
  runtimeAi = next
}

export function readEnv(): ServerEnv {
  const rawPort = process.env.PORT ? Number(process.env.PORT) : DEFAULT_PORT
  const base = _readTexts()
  return envSchema.parse({
    port: Number.isFinite(rawPort) ? rawPort : DEFAULT_PORT,
    ..._applyAi(base, runtimeAi),
  })
}

function _applyAi(base: Record<EnvKey, string>, over: AiOverride | null): Record<EnvKey, string> {
  if (!over) {
    return base
  }
  const out: Record<EnvKey, string> = { ...base }
  for (const [k, val] of Object.entries(over)) {
    if (val) {
      out[k as EnvKey] = val
    }
  }
  return out
}

function _readTexts(): Record<EnvKey, string> {
  const entries = Object.entries(ENV_NAMES).map(([key, name]) => {
    const fallback = ENV_DEFAULTS[key as EnvKey] ?? ''
    return [key, process.env[name] || fallback]
  })
  return Object.fromEntries(entries) as Record<EnvKey, string>
}
