'use strict'

/**
 * 约束后端 Zod 校验 schema 不得手写裸业务字面量（补齐 no-inline-string-union 与 no-magic-values 的顶层 schema 盲区）：
 * 1. z.enum([...]) 数组元素禁止写裸字符串字面量，必须引用冻结枚举成员（Object.freeze）；
 * 2. z.literal(...) 参数禁止写裸非空字符串或数字字面量，必须引用冻结枚举或模块级语义常量（空串 '' 放行）。
 */

function _unwrapExpr(node) {
  let cur = node
  while (
    cur
    && (
      cur.type === 'TSAsExpression'
      || cur.type === 'TSSatisfiesExpression'
      || cur.type === 'TSTypeAssertion'
      || cur.type === 'TSNonNullExpression'
    )
  ) {
    cur = cur.expression
  }
  return cur
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow raw string or number literals in z.enum([...]) and z.literal(...) in server-node; require frozen enum or named constant references',
    },
    schema: [],
    messages: {
      rawZodEnum:
        'Zod z.enum([...]) 禁止直接手写裸字面量（{{sample}}），请改为引用冻结枚举常量对象（Object.freeze）。',
      rawZodLiteral:
        'Zod z.literal({{sample}}) 禁止直接手写裸字面量，请抽为模块级命名常量或引用冻结枚举成员。',
    },
  },

  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (
          callee.type !== 'MemberExpression'
          || callee.computed
          || callee.object.type !== 'Identifier'
          || callee.object.name !== 'z'
          || callee.property.type !== 'Identifier'
        ) {
          return
        }
        const firstArg = _unwrapExpr(node.arguments[0])
        if (!firstArg) {
          return
        }

        if (callee.property.name === 'enum' && firstArg.type === 'ArrayExpression') {
          const rawLiterals = firstArg.elements
            .map(_unwrapExpr)
            .filter((el) => el && el.type === 'Literal' && typeof el.value === 'string')
          if (rawLiterals.length > 0) {
            const sample = rawLiterals
              .slice(0, 3)
              .map((el) => `'${el.value}'`)
              .join(', ')
            context.report({
              node: firstArg,
              messageId: 'rawZodEnum',
              data: { sample },
            })
          }
          return
        }

        if (callee.property.name === 'literal' && firstArg.type === 'Literal') {
          if (
            (typeof firstArg.value === 'string' && firstArg.value !== '')
            || typeof firstArg.value === 'number'
          ) {
            const sample = typeof firstArg.value === 'string'
              ? `'${firstArg.value}'`
              : String(firstArg.value)
            context.report({
              node: firstArg,
              messageId: 'rawZodLiteral',
              data: { sample },
            })
          }
        }
      },
    }
  },
}
