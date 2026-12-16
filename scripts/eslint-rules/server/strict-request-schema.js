'use strict'

/**
 * 约束后端云函数入参 schema 严格校验（零基线，对齐前端 careera/api-strict-io）：
 * 1. 禁止使用宽松的 z.object(...)，必须改用 z.strictObject(...) 显式拒绝未知多余字段；
 * 2. 禁止在入参校验中使用 z.preprocess(...)、z.coerce.*(...) 或 Zod .catch(...)，
 *    避免静默强转或吞掉非法输入参数、掩盖前后端协议漂移。
 */

function _isRootedAtZod(expr) {
  let cur = expr
  while (cur && cur.type === 'CallExpression' && cur.callee.type === 'MemberExpression' && !cur.callee.computed) {
    const obj = cur.callee.object
    if (obj.type === 'Identifier' && obj.name === 'z') {
      return true
    }
    if (
      obj.type === 'MemberExpression'
      && !obj.computed
      && obj.object.type === 'Identifier'
      && obj.object.name === 'z'
    ) {
      return true
    }
    cur = obj
  }
  return false
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require z.strictObject() and disallow loose z.preprocess/z.coerce/Zod .catch() in server-node function request schemas',
    },
    schema: [],
    messages: {
      useStrictObject:
        '接口入参 schema 禁止使用宽松的 z.object(...)，请改用 z.strictObject(...) 显式拒绝未知多余字段。',
      noLooseCoercion:
        '接口入参校验禁止使用「{{api}}」做隐式强转或静默吞错，请声明精确类型让非法参数直接返回 INVALID_PARAMS。',
    },
  },

  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') {
          return
        }
        if (callee.object.type === 'Identifier' && callee.object.name === 'z') {
          if (callee.property.name === 'object') {
            context.report({ node, messageId: 'useStrictObject' })
            return
          }
          if (callee.property.name === 'preprocess') {
            context.report({
              node,
              messageId: 'noLooseCoercion',
              data: { api: 'z.preprocess()' },
            })
            return
          }
        }
        if (
          callee.object.type === 'MemberExpression'
          && !callee.object.computed
          && callee.object.object.type === 'Identifier'
          && callee.object.object.name === 'z'
          && callee.object.property.type === 'Identifier'
          && callee.object.property.name === 'coerce'
        ) {
          context.report({
            node,
            messageId: 'noLooseCoercion',
            data: { api: `z.coerce.${callee.property.name}()` },
          })
          return
        }
        if (callee.property.name === 'catch' && _isRootedAtZod(callee.object)) {
          context.report({
            node,
            messageId: 'noLooseCoercion',
            data: { api: 'Zod .catch()' },
          })
        }
      },
    }
  },
}
