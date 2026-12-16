'use strict'

/**
 * 禁止通过压行硬凑 max-lines / max-lines-per-function 限制：
 * 1. packedMultilineObject：多行对象字面量或对象解构中，每行最多只能放 1 个属性；
 * 2. packedSingleLineObject：单行对象字面量超过 4 个属性必须换行展开；
 * 3. packedStatements：同一代码块内每行最多允许 1 条语句。
 */

const DEFAULT_MAX_SINGLE_LINE_PROPS = 4

function _checkObject(context, node, maxSingleLineProps, checkSingleLine) {
  const props = node.properties
  if (!Array.isArray(props) || props.length <= 1) {
    return
  }
  const isSingleLine = node.loc.start.line === node.loc.end.line
  if (isSingleLine) {
    if (checkSingleLine && props.length > maxSingleLineProps) {
      context.report({
        node,
        messageId: 'packedSingleLineObject',
        data: { count: String(props.length), max: String(maxSingleLineProps) },
      })
    }
    return
  }
  for (let i = 1; i < props.length; i += 1) {
    const prev = props[i - 1]
    const curr = props[i]
    if (prev.loc.end.line === curr.loc.start.line) {
      context.report({
        node: curr,
        messageId: 'packedMultilineObject',
      })
    }
  }
}

function _checkStatements(context, list) {
  if (!Array.isArray(list) || list.length <= 1) {
    return
  }
  for (let i = 1; i < list.length; i += 1) {
    const prev = list[i - 1]
    const curr = list[i]
    if (prev.loc.end.line === curr.loc.start.line) {
      context.report({
        node: curr,
        messageId: 'packedStatements',
      })
    }
  }
}

module.exports = {
  meta: {
    type: 'layout',
    docs: {
      description: '禁止多行对象压行堆叠属性、单行超长对象字面量与单行多语句',
    },
    schema: [
      {
        type: 'object',
        properties: {
          maxSingleLineProps: { type: 'integer', minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      packedMultilineObject:
        '多行对象中每行最多写 1 个属性，请换行展开，不要靠压行凑行数上限。',
      packedSingleLineObject:
        '单行对象字面量包含 {{count}} 个属性（上限 {{max}} 个），请换行展开为每行 1 个属性。',
      packedStatements:
        '每行最多只允许写 1 条语句，请换行拆分。',
    },
  },
  create(context) {
    const opts = context.options[0] || {}
    const maxSingleLineProps = opts.maxSingleLineProps ?? DEFAULT_MAX_SINGLE_LINE_PROPS

    return {
      ObjectExpression(node) {
        _checkObject(context, node, maxSingleLineProps, true)
      },
      ObjectPattern(node) {
        _checkObject(context, node, maxSingleLineProps, false)
      },
      Program(node) {
        _checkStatements(context, node.body)
      },
      BlockStatement(node) {
        _checkStatements(context, node.body)
      },
      SwitchCase(node) {
        _checkStatements(context, node.consequent)
      },
    }
  },
}
