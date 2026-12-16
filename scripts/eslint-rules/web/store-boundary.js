'use strict'

/**
 * 约束前端状态层（apps/web/src/store/）的纯粹边界：
 * store/ 禁止直接调用 fetch() 或 XMLHttpRequest（网络请求必须走 apps/web/src/api/）；
 * store/ 禁止直接操作 DOM（document.*），保持状态逻辑与视图解耦且易于单测。
 */

const path = require('node:path')

const STORE_PREFIX = 'apps/web/src/store/'

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow direct fetch/XHR and direct DOM manipulation inside apps/web/src/store/',
    },
    schema: [],
    messages: {
      noDirectNetwork:
        'store/ 层禁止直接调用 {{api}} 发起网络请求，请统一通过 apps/web/src/api/ 访问后端接口。',
      noDomAccess:
        'store/ 层禁止直接操作 document.* DOM 节点，界面渲染与焦点控制请留在 views/ 或 components/。',
    },
  },
  create(context) {
    if (!context.filename || context.filename === '<input>' || context.filename === '<text>') {
      return {}
    }
    const currentRel = _toPosix(path.relative(context.cwd, context.filename))
    if (!currentRel.startsWith(STORE_PREFIX) || currentRel.endsWith('.d.ts')) {
      return {}
    }

    return {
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
      MemberExpression(node) {
        if (node.object.type === 'Identifier' && node.object.name === 'document') {
          context.report({ node, messageId: 'noDomAccess' })
        }
      },
    }
  },
}
