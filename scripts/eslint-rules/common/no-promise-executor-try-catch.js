'use strict'

/**
 * 禁止在 new Promise((resolve, reject) => { ... }) 执行器里套只为了调用 reject 的冗余 try/catch：
 * Promise 构造函数本身会自动捕获执行器里的同步异常并转为 reject。
 */

function _containsRejectCall(node, rejectName, visitorKeys) {
  if (!node || typeof node !== 'object') {
    return false
  }
  if (
    node.type === 'CallExpression'
    && node.callee
    && node.callee.type === 'Identifier'
    && node.callee.name === rejectName
  ) {
    return true
  }
  if (
    node.type === 'FunctionDeclaration'
    || node.type === 'FunctionExpression'
    || node.type === 'ArrowFunctionExpression'
  ) {
    return false
  }
  const keys = visitorKeys[node.type] || []
  for (const key of keys) {
    const value = node[key]
    if (Array.isArray(value)) {
      if (value.some((item) => _containsRejectCall(item, rejectName, visitorKeys))) {
        return true
      }
    } else if (value && typeof value === 'object' && value.type) {
      if (_containsRejectCall(value, rejectName, visitorKeys)) {
        return true
      }
    }
  }
  return false
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: '禁止在 new Promise 执行器顶层写只为转发 reject 的冗余 try/catch',
    },
    schema: [],
    messages: {
      redundantTryCatch:
        'new Promise 执行器会自动把同步抛出的异常转为 reject，无需再手动套一层 try/catch 调用 {{rejectName}}()。',
    },
  },
  create(context) {
    const visitorKeys = context.sourceCode.visitorKeys
    return {
      NewExpression(node) {
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'Promise') {
          return
        }
        const executor = node.arguments[0]
        if (
          !executor
          || (executor.type !== 'ArrowFunctionExpression' && executor.type !== 'FunctionExpression')
          || !executor.body
          || executor.body.type !== 'BlockStatement'
        ) {
          return
        }
        const rejectParam = executor.params[1]
        if (!rejectParam || rejectParam.type !== 'Identifier') {
          return
        }
        const rejectName = rejectParam.name
        for (const stmt of executor.body.body) {
          if (
            stmt.type === 'TryStatement'
            && stmt.handler
            && !stmt.finalizer
            && _containsRejectCall(stmt.handler.body, rejectName, visitorKeys)
          ) {
            context.report({
              node: stmt,
              messageId: 'redundantTryCatch',
              data: { rejectName },
            })
          }
        }
      },
    }
  },
}
