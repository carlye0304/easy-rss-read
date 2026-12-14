'use strict'

/**
 * 禁止在 TypeScript 类型声明中直接手写字符串字面量联合类型（如 'application' | 'detail'），
 * 强制收敛为冻结枚举常量对象 Object.freeze({ ... } as const) 并派生类型 typeof ENUM[keyof typeof ENUM]。
 * 自动豁免 TypeScript 内置属性选择工具类型 Pick<T, 'a' | 'b'> 与 Omit<T, 'a' | 'b'> 的第 2 个类型参数。
 */

const KEY_SELECTOR_UTILS = new Set(['Pick', 'Omit'])

function _isPickOrOmitKeyArg(unionNode) {
  const instantiation = unionNode.parent
  if (
    !instantiation
    || (instantiation.type !== 'TSTypeParameterInstantiation' && instantiation.type !== 'TypeParameterInstantiation')
    || !Array.isArray(instantiation.params)
    || instantiation.params[1] !== unionNode
  ) {
    return false
  }
  const ref = instantiation.parent
  if (!ref || ref.type !== 'TSTypeReference') {
    return false
  }
  if (ref.typeName.type === 'Identifier') {
    return KEY_SELECTOR_UTILS.has(ref.typeName.name)
  }
  return false
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: '禁止直接手写字符串字面量联合类型，强制使用冻结枚举对象派生类型',
    },
    schema: [],
    messages: {
      inlineStringUnion:
        '禁止直接手写字符串字面量联合类型（{{sample}}），请收敛为冻结枚举 Object.freeze({ ... } as const) 并通过 typeof ENUM[keyof typeof ENUM] 派生类型。',
    },
  },

  create(context) {
    return {
      TSUnionType(node) {
        if (_isPickOrOmitKeyArg(node)) {
          return
        }
        const stringLiterals = node.types.filter(
          (member) => (
            member.type === 'TSLiteralType'
            && member.literal
            && member.literal.type === 'Literal'
            && typeof member.literal.value === 'string'
          ),
        )
        if (stringLiterals.length < 2) {
          return
        }
        const sample = stringLiterals
          .slice(0, 3)
          .map((item) => `'${item.literal.value}'`)
          .join(' | ')
        context.report({
          node,
          messageId: 'inlineStringUnion',
          data: { sample },
        })
      },
    }
  },
}
