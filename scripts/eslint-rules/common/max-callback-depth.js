'use strict'

function outerExpr(node) {
  while (node.parent?.expression === node
    || (node.parent?.type === 'ConditionalExpression' && node.parent.test !== node)) {
    node = node.parent
  }
  return node
}

function argCall(node) {
  const { parent } = node
  if (parent.type !== 'CallExpression' && parent.type !== 'NewExpression') return null
  return parent.arguments.includes(node) ? parent : null
}

function isCallback(node) {
  const expr = outerExpr(node)
  if (argCall(expr)) return true

  // wx.request 等接口把 success / fail 回调放在调用参数的配置对象里。
  const prop = expr.parent
  if (prop.type !== 'Property' || prop.kind !== 'init' || prop.value !== expr
    || prop.parent.type !== 'ObjectExpression') return false
  const callee = argCall(outerExpr(prop.parent))?.callee
  return callee?.type === 'MemberExpression'
    && callee.object.type === 'Identifier' && callee.object.name === 'wx'
}

module.exports = {
  meta: {
    type: 'suggestion',
    schema: [{ type: 'integer', minimum: 1 }],
    messages: {
      tooDeep: '回调嵌套了 {{depth}} 层，最多允许 {{max}} 层。',
    },
  },

  create(context) {
    const max = context.options[0] ?? 3
    const depths = new WeakMap()

    return {
      ':function'(node) {
        if (!isCallback(node)) return
        let ancestor = node.parent
        while (ancestor && !depths.has(ancestor)) ancestor = ancestor.parent
        const depth = (depths.get(ancestor) ?? 0) + 1
        depths.set(node, depth)
        if (depth > max) context.report({ node, messageId: 'tooDeep', data: { depth, max } })
      },
    }
  },
}
