'use strict'

const SCOPE_TYPES = new Set([
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
  'StaticBlock',
])

module.exports = {
  meta: {
    type: 'suggestion',
    schema: [{ type: 'integer', minimum: 1 }],
    messages: {
      tooDeep: '条件嵌套了 {{depth}} 层，最多允许 {{max}} 层。可以优先用 early return 缩短嵌套。',
    },
  },

  create(context) {
    const max = context.options[0] ?? 3
    const depths = new WeakMap()

    return {
      'IfStatement, SwitchStatement, ConditionalExpression'(node) {
        // else if 与前一个 if 属于同一条分支链，只在链的第一个 if 计一层。
        if (node.type === 'IfStatement' && node.parent.type === 'IfStatement'
          && node.parent.alternate === node) return

        let depth = 1
        for (let parent = node.parent; parent && !SCOPE_TYPES.has(parent.type); parent = parent.parent) {
          if (!depths.has(parent)) continue
          depth = depths.get(parent) + 1
          break
        }
        depths.set(node, depth)
        if (depth > max) context.report({ node, messageId: 'tooDeep', data: { depth, max } })
      },
    }
  },
}
