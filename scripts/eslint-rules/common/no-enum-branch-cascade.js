'use strict'

/**
 * 禁止在同一条件表达式（|| 或 && 链）中对同一个变量或字段连写 >= 3 次等值/不等值枚举比较：
 * - 例如 `tier === TIER.MEMBER || tier === TIER.CHADAN || tier === TIER.COMPANION`
 * - 或 `ch !== NEWLINE && ch !== CR && ch !== TAB`
 * 引导改用 Set.has()、权值映射表（RANK[x] >= ...）或 Map 查找表，避免手写长链条件枚举。
 */

const MIN_CASCADE = 3

function _isUpperConstName(name) {
  if (!name || name.length === 0) {
    return false
  }
  const first = name.charCodeAt(0)
  if (first < 65 || first > 90) {
    return false
  }
  for (let i = 1; i < name.length; i += 1) {
    const code = name.charCodeAt(i)
    const isUpper = code >= 65 && code <= 90
    const isDigit = code >= 48 && code <= 57
    if (!isUpper && !isDigit && name[i] !== '_') {
      return false
    }
  }
  return true
}

function _exprKey(node) {
  if (!node) {
    return null
  }
  if (node.type === 'Identifier') {
    return node.name
  }
  if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
    const base = _exprKey(node.object)
    return base ? `${base}.${node.property.name}` : null
  }
  return null
}

function _isConstantLike(node) {
  if (!node) {
    return false
  }
  if (node.type === 'Literal') {
    return true
  }
  if (node.type === 'Identifier') {
    return _isUpperConstName(node.name)
  }
  if (
    node.type === 'MemberExpression'
    && !node.computed
    && node.object.type === 'Identifier'
    && node.property.type === 'Identifier'
    && (_isUpperConstName(node.object.name) || _isUpperConstName(node.property.name))
  ) {
    return true
  }
  return false
}

function _flattenLogical(node, operator, out) {
  if (node.type === 'LogicalExpression' && node.operator === operator) {
    _flattenLogical(node.left, operator, out)
    _flattenLogical(node.right, operator, out)
    return
  }
  out.push(node)
}

function _comparedTarget(term, allowedOps) {
  if (term.type !== 'BinaryExpression' || !allowedOps.has(term.operator)) {
    return null
  }
  const leftKey = _exprKey(term.left)
  const rightKey = _exprKey(term.right)
  if (leftKey && _isConstantLike(term.right) && !_isConstantLike(term.left)) {
    return leftKey
  }
  if (rightKey && _isConstantLike(term.left) && !_isConstantLike(term.right)) {
    return rightKey
  }
  return null
}

const EQ_OPS = new Set(['===', '=='])
const NEQ_OPS = new Set(['!==', '!='])

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow cascading >= 3 equality/inequality checks on the same variable in one logical chain',
    },
    schema: [],
    messages: {
      enumBranchCascade:
        '同一表达式「{{target}}」在条件中连续枚举比较了 {{count}} 次；请改用 Set.has()、权值映射表（RANK[x] >= ...）或 Map 查找表替代分支拼接。',
    },
  },

  create(context) {
    return {
      LogicalExpression(node) {
        if (node.operator !== '||' && node.operator !== '&&') {
          return
        }
        // 只在同运算符链的顶层节点统计一次，避免子表达式重复报错。
        if (node.parent && node.parent.type === 'LogicalExpression' && node.parent.operator === node.operator) {
          return
        }
        const allowedOps = node.operator === '||' ? EQ_OPS : NEQ_OPS
        const terms = []
        _flattenLogical(node, node.operator, terms)
        if (terms.length < MIN_CASCADE) {
          return
        }
        const counts = new Map()
        for (const term of terms) {
          const target = _comparedTarget(term, allowedOps)
          if (!target) {
            continue
          }
          counts.set(target, (counts.get(target) || 0) + 1)
        }
        for (const [target, count] of counts) {
          if (count >= MIN_CASCADE) {
            context.report({
              node,
              messageId: 'enumBranchCascade',
              data: { target, count: String(count) },
            })
          }
        }
      },
    }
  },
}
