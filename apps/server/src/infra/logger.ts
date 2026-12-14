const LOG_LEVEL = Object.freeze({
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
} as const)

type LogLevel = (typeof LOG_LEVEL)[keyof typeof LOG_LEVEL]

export interface LogMeta {
  readonly [key: string]: string | number | boolean | null | undefined
}

const NEWLINE = '\n'

export const log = Object.freeze({
  info(msg: string, meta?: LogMeta): void {
    _writeLine(LOG_LEVEL.INFO, msg, meta)
  },
  warn(msg: string, meta?: LogMeta): void {
    _writeLine(LOG_LEVEL.WARN, msg, meta)
  },
  error(msg: string, meta?: LogMeta): void {
    _writeLine(LOG_LEVEL.ERROR, msg, meta)
  },
})

function _writeLine(level: LogLevel, msg: string, meta?: LogMeta): void {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    msg,
    ...meta,
  })
  if (level === LOG_LEVEL.ERROR) {
    process.stderr.write(`${line}${NEWLINE}`)
    return
  }
  process.stdout.write(`${line}${NEWLINE}`)
}
