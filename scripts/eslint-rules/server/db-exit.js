'use strict'

/**
 * 后端 SQLite 数据库单一出口门禁（适配 better-sqlite3）：
 * 仅 apps/server/src/infra/db.ts 允许运行时导入 better-sqlite3 或实例化数据库连接；
 * 仅基础设施层（infra/ 与 domains/*\/infrastructure/）允许导入 better-sqlite3 类型；
 * 禁止在 routes/、flows/ 与 domains/*\/application/ 直接调用 db() 查库（查询与建表统一留在 infrastructure/ 或 infra/db.ts，跨写事务统一用 withTx()）。
 */

const path = require('node:path')

const DB_FILE = 'apps/server/src/infra/db.ts'
const INFRA_PREFIX = 'apps/server/src/infra/'
const ROUTES_PREFIX = 'apps/server/src/routes/'
const FLOWS_PREFIX = 'apps/server/src/flows/'
const DOMAINS_PREFIX = 'apps/server/src/domains/'
const APPLICATION_SEGMENT = '/application/'
const INFRASTRUCTURE_SEGMENT = '/infrastructure/'
const SQLITE_PKG = 'better-sqlite3'
const APP_DISALLOWED_DB_IMPORTS = new Set(['db'])

function _toRelPosix(cwd, filename) {
  const rel = path.isAbsolute(filename) ? path.relative(cwd, filename) : filename
  return rel.split(path.sep).join('/')
}

function _isDbModuleSource(source) {
  if (typeof source !== 'string') return false
  return source === '@/infra/db'
    || source === '@/infra/db.js'
    || source.endsWith('/infra/db')
    || source.endsWith('/infra/db.js')
}

function _isAppOrRouteLayer(rel) {
  return rel.startsWith(ROUTES_PREFIX)
    || rel.startsWith(FLOWS_PREFIX)
    || (rel.startsWith(DOMAINS_PREFIX) && rel.includes(APPLICATION_SEGMENT))
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce apps/server/src/infra/db.ts as the single better-sqlite3 database exit',
    },
    schema: [],
    messages: {
      rawSqliteImport:
        '禁止绕过 src/infra/db.ts 直接运行时导入 better-sqlite3，请统一使用 `@/infra/db` 的 db() / withTx()。',
      noSqliteTypeLeak:
        '禁止在基础设施层（infra/、domains/*/infrastructure/）之外导入 better-sqlite3（含 import type），请勿将 SQLite 驱动细节泄漏到领域或应用层。',
      noAppLayerDbCall:
        '禁止在 routes/、flows/ 或 application/ 层直接导入或调用 db() 查库；SQL 读写请下沉到对应领域 infrastructure/（多步写事务仅允许使用 withTx()）。',
    },
  },

  create(context) {
    const filename = context.filename
    const isRealFile = Boolean(filename && filename !== '<input>' && filename !== '<text>')
    const rel = isRealFile ? _toRelPosix(context.cwd, filename) : ''
    const isDbFile = rel === DB_FILE
    const allowSqliteTypes = !isRealFile
      || rel.startsWith(INFRA_PREFIX)
      || (rel.startsWith(DOMAINS_PREFIX) && rel.includes(INFRASTRUCTURE_SEGMENT))
    const forbidDirectDb = isRealFile && _isAppOrRouteLayer(rel)

    return {
      ImportDeclaration(node) {
        const source = node.source?.value
        if (source === SQLITE_PKG) {
          if (node.importKind === 'type') {
            if (!allowSqliteTypes) {
              context.report({ node: node.source, messageId: 'noSqliteTypeLeak' })
            }
            return
          }
          if (!isDbFile) {
            context.report({ node: node.source, messageId: 'rawSqliteImport' })
          }
          return
        }
        if (node.importKind === 'type') return
        if (forbidDirectDb && _isDbModuleSource(source)) {
          for (const spec of node.specifiers) {
            if (spec.type === 'ImportSpecifier' && APP_DISALLOWED_DB_IMPORTS.has(spec.imported.name)) {
              context.report({ node: spec, messageId: 'noAppLayerDbCall' })
            } else if (spec.type === 'ImportNamespaceSpecifier' || spec.type === 'ImportDefaultSpecifier') {
              context.report({ node: spec, messageId: 'noAppLayerDbCall' })
            }
          }
        }
      },

      CallExpression(node) {
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'require'
          && node.arguments.length === 1
          && node.arguments[0].type === 'Literal'
          && node.arguments[0].value === SQLITE_PKG
          && !isDbFile
        ) {
          context.report({ node: node.arguments[0], messageId: 'rawSqliteImport' })
        }
      },
    }
  },
}
