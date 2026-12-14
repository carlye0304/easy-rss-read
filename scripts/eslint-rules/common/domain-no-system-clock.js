'use strict'

/**
 * 约束前后端领域层（domain/）禁止直接读取系统当前时间（Date.now()、new Date()、Date()）：
 * 领域规则必须由上层用例或调用方显式传入 now / today，确保确定性、跨零点北京时间一致性与单测可控。
 */

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow reading system wall-clock time (Date.now() / new Date()) directly inside domain modules',
    },
    schema: [],
    messages: {
      noSystemClock:
        '领域层禁止直接调用「{{expr}}」读取系统当前时间；请由上层显式传入 now / today 参数，保持领域纯函数可预测与可测。',
    },
  },

  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node
        if (
          callee.type === 'MemberExpression'
          && !callee.computed
          && callee.object.type === 'Identifier'
          && callee.object.name === 'Date'
          && callee.property.type === 'Identifier'
          && callee.property.name === 'now'
        ) {
          context.report({
            node,
            messageId: 'noSystemClock',
            data: { expr: 'Date.now()' },
          })
          return
        }
        if (callee.type === 'Identifier' && callee.name === 'Date' && node.arguments.length === 0) {
          context.report({
            node,
            messageId: 'noSystemClock',
            data: { expr: 'Date()' },
          })
        }
      },

      NewExpression(node) {
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'Date'
          && node.arguments.length === 0
        ) {
          context.report({
            node,
            messageId: 'noSystemClock',
            data: { expr: 'new Date()' },
          })
        }
      },
    }
  },
}
