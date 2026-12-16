'use strict'

/**
 * 禁止在后端业务域（domains/）、跨领域编排（flows/）、接口入口（functions/）与 HTTP 路由层（routes/）私自使用脱钩异步钩子：
 * 1. 禁止导入 node:async_hooks / async_hooks（仅 infra/db.ts 与 shared/platform/logger.ts 统一管理 AsyncLocalStorage）；
 * 2. 禁止调用 setImmediate 发起脱离请求生命周期的“响应后后台回调”，异步后台任务统一走 Hatchet task。
 */

const ASYNC_HOOK_PKGS = new Set(['node:async_hooks', 'async_hooks'])
const GLOBAL_OBJ_NAMES = new Set(['global', 'globalThis'])

function _isSetImmediateCall(node) {
  const callee = node.callee
  if (callee.type === 'Identifier' && callee.name === 'setImmediate') {
    return true
  }
  return (
    callee.type === 'MemberExpression'
    && !callee.computed
    && callee.object.type === 'Identifier'
    && GLOBAL_OBJ_NAMES.has(callee.object.name)
    && callee.property.type === 'Identifier'
    && callee.property.name === 'setImmediate'
  )
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow node:async_hooks and detached setImmediate callbacks in backend domains, functions, and routes',
    },
    schema: [],
    messages: {
      noAsyncHooks:
        '业务域、跨领域编排、接口入口与路由层禁止直接导入 node:async_hooks；异步上下文由 infra/db.ts 与 shared/platform/logger.ts 统一管理。',
      noSetImmediate:
        '业务域、接口入口与路由层禁止调用 setImmediate 发起脱离请求生命周期的后台回调；异步任务请交由 Hatchet task 执行。',
    },
  },

  create(context) {
    return {
      ImportDeclaration(node) {
        if (typeof node.source?.value === 'string' && ASYNC_HOOK_PKGS.has(node.source.value)) {
          context.report({ node, messageId: 'noAsyncHooks' })
        }
      },

      CallExpression(node) {
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'require'
          && node.arguments.length === 1
          && node.arguments[0].type === 'Literal'
          && typeof node.arguments[0].value === 'string'
          && ASYNC_HOOK_PKGS.has(node.arguments[0].value)
        ) {
          context.report({ node, messageId: 'noAsyncHooks' })
          return
        }
        if (_isSetImmediateCall(node)) {
          context.report({ node, messageId: 'noSetImmediate' })
        }
      },
    }
  },
}
