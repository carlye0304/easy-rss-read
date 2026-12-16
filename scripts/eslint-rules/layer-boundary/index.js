'use strict'

/**
 * 守住前端 apps/web/src/ 目录分层的单向依赖方向：
 * 每个文件必须落在 zones.js 已登记目录；
 * 仅允许按 ALLOWED_DEPENDENCIES 单向下层引用（components 严禁引用 store / api）；
 * 严禁跨子包引入后端 apps/server 或 Node/SQLite 专属依赖。
 */

const path = require('node:path')
const {
  ALLOWED_DEPENDENCIES,
  TSX_ALLOWED_ZONES,
  ZONE,
  classifyZone,
} = require('./zones')

const WEB_SRC_PREFIX = 'apps/web/src/'
const VIEWS_PREFIX = 'apps/web/src/views/'
const FORBIDDEN_SERVER_PKGS = new Set([
  '@easy-rss/server',
  'better-sqlite3',
  'hono',
  '@hono/node-server',
])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _stripCodeExt(relPath) {
  for (const ext of ['.tsx', '.ts', '.jsx', '.js']) {
    if (relPath.endsWith(ext)) {
      return relPath.slice(0, -ext.length)
    }
  }
  return relPath
}

function _viewGroupFor(rel) {
  if (!rel.startsWith(VIEWS_PREFIX)) return null
  const rest = rel.slice(VIEWS_PREFIX.length)
  const parts = rest.split('/')
  return parts.length >= 2 ? parts[0] : null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: '约束 apps/web/src/ 各目录之间的单向分层依赖方向',
    },
    schema: [],
    messages: {
      unregisteredDir:
        '「{{file}}」所在目录尚未在 scripts/eslint-rules/layer-boundary/zones.js 登记职责，禁止散放未分层文件。',
      tsOnly:
        '前端源码禁止新增或保留 JavaScript 文件（{{file}}），请统一使用 TypeScript（.ts / .tsx）。',
      noJsxInPureLayer:
        '前端「{{zone}}」层必须保持纯 TypeScript（.ts），禁止混入 JSX 组件文件（{{file}}）。',
      forbiddenDependency:
        '前端分层越界：「{{fromZone}}」层禁止依赖「{{toZone}}」层（「{{target}}」）；请保持 views -> components/store/api/domain 且 components 零 store/api 耦合。',
      noCrossViewImport:
        '禁止视图子目录「{{fromView}}」跨目录直连另一视图「{{toView}}」的内部文件「{{target}}」；跨视图复用组件请下沉到 components/ 或 domain/。',
      noServerInWeb:
        '前端 apps/web 禁止导入后端模块或 Node 专属包「{{spec}}」；前后端共享类型与契约请统一从 `@easy-rss/shared` 导入。',
    },
  },
  create(context) {
    if (!context.filename || context.filename === '<input>' || context.filename === '<text>') {
      return {}
    }
    const currentRel = _toPosix(path.relative(context.cwd, context.filename))
    if (!currentRel.startsWith(WEB_SRC_PREFIX) || currentRel.endsWith('.d.ts')) {
      return {}
    }
    const fromZone = classifyZone(currentRel)
    const fileDir = path.dirname(context.filename)

    function _resolveRel(spec) {
      if (spec.startsWith('@/')) {
        return `${WEB_SRC_PREFIX}${spec.slice(2)}`
      }
      if (spec.startsWith('.')) {
        return _toPosix(path.relative(context.cwd, path.resolve(fileDir, spec)))
      }
      return null
    }

    function _checkSource(sourceNode) {
      if (!fromZone || !sourceNode || typeof sourceNode.value !== 'string') {
        return
      }
      const spec = sourceNode.value
      if (FORBIDDEN_SERVER_PKGS.has(spec) || spec.startsWith('node:')) {
        context.report({
          node: sourceNode,
          messageId: 'noServerInWeb',
          data: { spec },
        })
        return
      }
      const rawRel = _resolveRel(spec)
      if (!rawRel) {
        return
      }
      if (rawRel.startsWith('apps/server/')) {
        context.report({
          node: sourceNode,
          messageId: 'noServerInWeb',
          data: { spec },
        })
        return
      }
      if (rawRel.endsWith('.css')) {
        return
      }
      const rel = _stripCodeExt(rawRel)
      const toZone = classifyZone(rel) || classifyZone(`${rel}/`)
      if (!toZone) {
        return
      }
      const target = rel.slice(WEB_SRC_PREFIX.length)
      if (toZone === fromZone) {
        if (fromZone === ZONE.VIEWS) {
          const fromView = _viewGroupFor(currentRel)
          const toView = _viewGroupFor(rel)
          if (fromView && toView && fromView !== toView) {
            context.report({
              node: sourceNode,
              messageId: 'noCrossViewImport',
              data: { fromView, toView, target },
            })
          }
        }
        return
      }
      if (!ALLOWED_DEPENDENCIES[fromZone].includes(toZone)) {
        context.report({
          node: sourceNode,
          messageId: 'forbiddenDependency',
          data: { fromZone, toZone, target },
        })
      }
    }

    return {
      Program(node) {
        if (!fromZone) {
          context.report({ node, messageId: 'unregisteredDir', data: { file: currentRel } })
          return
        }
        if (currentRel.endsWith('.js') || currentRel.endsWith('.jsx')) {
          context.report({ node, messageId: 'tsOnly', data: { file: currentRel } })
          return
        }
        if (currentRel.endsWith('.tsx') && !TSX_ALLOWED_ZONES.has(fromZone)) {
          context.report({
            node,
            messageId: 'noJsxInPureLayer',
            data: { zone: fromZone, file: currentRel },
          })
        }
      },
      ImportDeclaration(node) {
        _checkSource(node.source)
      },
      ImportExpression(node) {
        _checkSource(node.source)
      },
      ExportNamedDeclaration(node) {
        _checkSource(node.source)
      },
      ExportAllDeclaration(node) {
        _checkSource(node.source)
      },
      CallExpression(node) {
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'require'
          && node.arguments.length > 0
          && node.arguments[0].type === 'Literal'
        ) {
          _checkSource(node.arguments[0])
        }
      },
    }
  },
}
