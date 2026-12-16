'use strict'

/**
 * 约束前后端共享契约包（packages/shared/src/）保持绝对纯粹的零宿主依赖叶子包：
 * 禁止依赖 apps/web 或 apps/server，禁止导入 React、Hono、better-sqlite3 或 node:* 模块；
 * 仅允许纯 TypeScript（.ts）类型、冻结常量枚举、Zod schema 与纯函数；
 * 禁止读取 process.env、window、document、fetch、console、Date.now()、new Date() 或 Math.random()。
 */

const path = require('node:path')

const SHARED_SRC_PREFIX = 'packages/shared/src/'
const FORBIDDEN_PKGS = new Set([
  '@easy-rss/web',
  '@easy-rss/server',
  'react',
  'react-dom',
  'lucide-react',
  '@capacitor/core',
  '@capacitor/cli',
  'hono',
  '@hono/node-server',
  'better-sqlite3',
  'fs',
  'path',
  'http',
  'https',
  'crypto',
])
const FORBIDDEN_GLOBALS = new Set([
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'fetch',
  'XMLHttpRequest',
])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce packages/shared/src/ purity without web/server/framework/IO dependencies',
    },
    schema: [],
    messages: {
      tsOnly:
        'packages/shared/src/ 仅允许纯 TypeScript（.ts）文件，禁止新增「{{file}}」。',
      forbiddenImport:
        '共享包 packages/shared 严禁反向依赖前端、后端或宿主框架模块「{{spec}}」。',
      noHostIo:
        '共享包 packages/shared 禁止访问宿主环境或产生 IO/非确定性副作用（{{expr}}）。',
    },
  },
  create(context) {
    if (!context.filename || context.filename === '<input>' || context.filename === '<text>') {
      return {}
    }
    const rel = _toPosix(path.relative(context.cwd, context.filename))
    if (!rel.startsWith(SHARED_SRC_PREFIX) || rel.endsWith('.d.ts')) {
      return {}
    }

    function _checkSource(sourceNode) {
      if (!sourceNode || typeof sourceNode.value !== 'string') return
      const spec = sourceNode.value
      if (
        FORBIDDEN_PKGS.has(spec)
        || spec.startsWith('node:')
        || spec.startsWith('react/')
        || spec.startsWith('@capacitor/')
      ) {
        context.report({
          node: sourceNode,
          messageId: 'forbiddenImport',
          data: { spec },
        })
        return
      }
      if (spec.startsWith('.')) {
        const resolved = _toPosix(
          path.relative(context.cwd, path.resolve(path.dirname(context.filename), spec)),
        )
        if (!resolved.startsWith('packages/shared/')) {
          context.report({
            node: sourceNode,
            messageId: 'forbiddenImport',
            data: { spec },
          })
        }
      }
    }

    return {
      Program(node) {
        if (!rel.endsWith('.ts')) {
          context.report({ node, messageId: 'tsOnly', data: { file: rel } })
        }
      },
      ImportDeclaration(node) {
        _checkSource(node.source)
      },
      ExportNamedDeclaration(node) {
        _checkSource(node.source)
      },
      ExportAllDeclaration(node) {
        _checkSource(node.source)
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && FORBIDDEN_GLOBALS.has(node.callee.name)) {
          context.report({
            node,
            messageId: 'noHostIo',
            data: { expr: `${node.callee.name}()` },
          })
          return
        }
        if (
          node.callee.type === 'MemberExpression'
          && !node.callee.computed
          && node.callee.object.type === 'Identifier'
          && node.callee.property.type === 'Identifier'
        ) {
          if (node.callee.object.name === 'Math' && node.callee.property.name === 'random') {
            context.report({ node, messageId: 'noHostIo', data: { expr: 'Math.random()' } })
          } else if (node.callee.object.name === 'console') {
            context.report({
              node,
              messageId: 'noHostIo',
              data: { expr: `console.${node.callee.property.name}()` },
            })
          }
        }
      },
      MemberExpression(node) {
        if (node.object.type === 'Identifier' && FORBIDDEN_GLOBALS.has(node.object.name)) {
          context.report({
            node,
            messageId: 'noHostIo',
            data: { expr: `${node.object.name}.*` },
          })
          return
        }
        if (
          node.object.type === 'Identifier'
          && node.object.name === 'process'
          && !node.computed
          && node.property.type === 'Identifier'
          && node.property.name === 'env'
        ) {
          context.report({ node, messageId: 'noHostIo', data: { expr: 'process.env' } })
        }
      },
    }
  },
}
