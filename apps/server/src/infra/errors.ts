export const ERR_CODE = Object.freeze({
  BAD_INPUT: 'BAD_INPUT',
  NOT_FOUND: 'NOT_FOUND',
  UPSTREAM_FAIL: 'UPSTREAM_FAIL',
  AUTH_FAIL: 'AUTH_FAIL',
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  DB_FAIL: 'DB_FAIL',
} as const)

export type ErrCode = (typeof ERR_CODE)[keyof typeof ERR_CODE]

export const HTTP_STATUS = Object.freeze({
  BAD_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UPSTREAM: 502,
} as const)

const BAD_REQ_STATUS = 400
const APP_ERROR_NAME = 'AppError'

export class AppError extends Error {
  readonly code: ErrCode
  readonly status: number

  constructor(code: ErrCode, message: string, status = BAD_REQ_STATUS) {
    super(message)
    this.name = APP_ERROR_NAME
    this.code = code
    this.status = status
  }
}

export function fail(code: ErrCode, message: string, status = BAD_REQ_STATUS): never {
  throw new AppError(code, message, status)
}

export function isAppError(cause: unknown): cause is AppError {
  return cause instanceof AppError
}
