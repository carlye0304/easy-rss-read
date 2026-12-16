'use strict'

/**
 * 约束后端除 apps/server/src/config/ 之外禁止直接读取 process.env：
 * 环境变量必须统一在 config/env.ts 中经 Zod 校验后按语义导出。
 */

const path = require('node:path')

const CONFIG_PREFIX = 'apps/server/src/config/'

function _toRelPosix(cwd, filename) {
  const rel = path.isAbsolute(filename) ? path.relative(cwd, filename) : filename
  return rel.split(path.sep).join('/')
}

function _isProcessEnv(node) {
  if (!node || node.type !== 'MemberExpression') return false
  if (node.object.type !== 'Identifier' || node.object.name !== 'process') return false
  if (!node.computed && node.property.type === 'Identifier') {
    return node.property.name === 'env'
  }
  return node.computed && node.property.type === 'Literal' && node.property.value === 'env'
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow reading process.env outside apps/server/src/config/',
    },
    schema: [],
    messages: {
      rawProcessEnv:
        '禁止在 config/ 之外直接读取 process.env，请将环境变量统一收敛到 `@/config/env` 经 Zod 校验后再导出。',
    },
  },

  create(context) {
    const filename = context.filename
    if (filename && filename !== '<input>' && filename !== '<text>') {
      const rel = _toRelPosix(context.cwd, filename)
      if (rel.startsWith(CONFIG_PREFIX)) {
        return {}
      }
    }
    return {
      MemberExpression(node) {
        if (_isProcessEnv(node)) {
          context.report({ node, messageId: 'rawProcessEnv' })
        }
      },
    }
  },
}
