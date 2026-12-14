'use strict'

/**
 * 约束前端组件层（components/）与视图层（views/）的网络边界：
 * components/ 与 views/ 禁止直接调用 fetch() 或 new XMLHttpRequest()，所有 HTTP 请求必须统一经过 apps/web/src/api/；
 * components/ 额外禁止导入 api/ 或 store/（数据与回调统一由 views/ 通过 props 传入，保持纯展示与交互组件可测可复用）。
 */

const path = require('node:path')

const COMPONENTS_PREFIX = 'apps/web/src/components/'
const VIEWS_PREFIX = 'apps/web/src/views/'

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _isForbiddenCompTarget(spec, fromFile, cwd) {
  if (typeof spec !== 'string' || !spec) return null
  if (spec.startsWith('@/api/') || spec === '@/api') return 'api'
  if (spec.startsWith('@/store/') || spec === '@/store') return 'store'
  if (spec.startsWith('.')) {
    const resolved = _toPosix(path.relative(cwd, path.resolve(path.dirname(fromFile), spec)))
    if (resolved === 'apps/web/src/api' || resolved.startsWith('apps/web/src/api/')) return 'api'
    if (resolved === 'apps/web/src/store' || resolved.startsWith('apps/web/src/store/')) return 'store'
  }
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow direct fetch/XHR in components and views, and disallow api/store imports in components',
    },
    schema: [],
    messages: {
      noCompApiOrStore:
        '纯组件目录 components/ 禁止导入「{{layer}}/」（{{spec}}）；请由上层 views/ 连接 store/ 与 api/ 并通过 props 传入数据与事件回调。',
      noDirectNetwork:
        '视图与组件层禁止直接调用 {{api}} 发起网络请求；所有接口请求必须统一封装在 apps/web/src/api/ 中。',
    },
  },

  create(context) {
    const filename = context.filename
    if (!filename || filename === '<input>' || filename === '<text>' || filename.endsWith('.d.ts')) {
      return {}
    }
    const rel = _toPosix(path.relative(context.cwd, filename))
    const isComp = rel.startsWith(COMPONENTS_PREFIX)
    const isView = rel.startsWith(VIEWS_PREFIX)
    if (!isComp && !isView) {
      return {}
    }

    return {
      ImportDeclaration(node) {
        if (!isComp) return
        const spec = node.source && typeof node.source.value === 'string' ? node.source.value : ''
        const hit = _isForbiddenCompTarget(spec, filename, context.cwd)
        if (hit) {
          context.report({
            node: node.source,
            messageId: 'noCompApiOrStore',
            data: { layer: hit, spec },
          })
        }
      },

      CallExpression(node) {
        const callee = node.callee
        if (callee.type === 'Identifier' && callee.name === 'fetch') {
          context.report({ node, messageId: 'noDirectNetwork', data: { api: 'fetch()' } })
          return
        }
        if (
          callee.type === 'MemberExpression'
          && !callee.computed
          && callee.object.type === 'Identifier'
          && (callee.object.name === 'window' || callee.object.name === 'globalThis')
          && callee.property.type === 'Identifier'
          && callee.property.name === 'fetch'
        ) {
          context.report({ node, messageId: 'noDirectNetwork', data: { api: `${callee.object.name}.fetch()` } })
        }
      },

      NewExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'XMLHttpRequest') {
          context.report({ node, messageId: 'noDirectNetwork', data: { api: 'new XMLHttpRequest()' } })
        }
      },
    }
  },
}
