'use strict'

/**
 * 禁止在业务 TypeScript 代码中手写运行时 typeof 类型判断：
 * 内部已有明确类型的值直接按 TypeScript 类型处理；外部不可信输入统一用 zod schema 校验；
 * 仅放行宿主环境存在性探测（Buffer / globalThis / process / window / document / navigator）。
 */

const EQ_OPERATORS = new Set(['===', '!==', '==', '!='])
const HOST_GLOBAL_NAMES = new Set(['Buffer', 'globalThis', 'process', 'window', 'document', 'navigator'])

function _otherBinarySide(binary, node) {
  if (binary.left === node) {
    return binary.right
  }
  if (binary.right === node) {
    return binary.left
  }
  return null
}

function _isStringLiteral(node, expected) {
  return Boolean(node && node.type === 'Literal' && node.value === expected)
}

function _isHostGlobalProbe(node) {
  const parent = node.parent
  if (!parent || parent.type !== 'BinaryExpression' || !EQ_OPERATORS.has(parent.operator)) {
    return false
  }
  const other = _otherBinarySide(parent, node)
  return Boolean(
    node.argument.type === 'Identifier'
    && HOST_GLOBAL_NAMES.has(node.argument.name)
    && _isStringLiteral(other, 'undefined'),
  )
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: '禁止在 TypeScript 中手写运行时 typeof 校验，外部输入统一使用 zod schema',
    },
    schema: [],
    messages: {
      forbidden:
        '禁止手写运行时 typeof 判断：内部值请直接依赖 TypeScript 类型或判空，外部不可信输入请改用 zod schema（safeParse / parse）校验。',
    },
  },
  create(context) {
    return {
      UnaryExpression(node) {
        if (node.operator !== 'typeof') {
          return
        }
        if (_isHostGlobalProbe(node)) {
          return
        }
        context.report({
          node,
          messageId: 'forbidden',
        })
      },
    }
  },
}
