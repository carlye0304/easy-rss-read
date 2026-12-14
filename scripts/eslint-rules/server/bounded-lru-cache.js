'use strict'

/**
 * 约束后端进程内 LRUCache 必须显式配置内存上限与刷新容错，防止内存泄漏与 DB 抖动击穿：
 * 1. 所有 new LRUCache({...}) 必须显式声明 max（或 maxSize）与 ttl；
 * 2. 配置了 fetchMethod 的缓存必须显式声明 allowStaleOnFetchRejection: true 与 noDeleteOnFetchRejection: true，
 *    确保数据库短暂异常时继续保留旧缓存而不是清空击穿数据库。
 */

const LRU_PKG = 'lru-cache'
const LRU_EXPORT = 'LRUCache'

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

function _propKeyName(prop) {
  if (!prop || prop.type !== 'Property' || prop.computed) {
    return null
  }
  if (prop.key.type === 'Identifier') {
    return prop.key.name
  }
  if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') {
    return prop.key.value
  }
  return null
}

function _isTrueLiteral(node) {
  const expr = _unwrapExpr(node)
  return Boolean(expr && expr.type === 'Literal' && expr.value === true)
}

function _resolveObjectExpr(node, constInits) {
  let cur = _unwrapExpr(node)
  const seen = new Set()
  while (cur && cur.type === 'Identifier' && !seen.has(cur.name)) {
    seen.add(cur.name)
    const next = constInits.get(cur.name)
    if (!next) {
      break
    }
    cur = _unwrapExpr(next)
  }
  return cur && cur.type === 'ObjectExpression' ? cur : null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require bounded max/ttl and stale-on-rejection resilience options on server-node LRUCache instances',
    },
    schema: [],
    messages: {
      requireOptionsObject:
        'new LRUCache() 必须显式传入配置对象（包含 max/maxSize 与 ttl），禁止使用无边界默认配置。',
      missingCapacityOrTtl:
        'new LRUCache() 必须同时显式配置容量上限（max 或 maxSize）与过期时间（ttl），避免进程内缓存无限增长。',
      missingFetchResilience:
        '配置了 fetchMethod 的 LRUCache 必须显式开启 allowStaleOnFetchRejection: true 与 noDeleteOnFetchRejection: true（缺少 {{missing}}），防止数据库抖动时清空缓存击穿上游。',
    },
  },

  create(context) {
    const lruNames = new Set([LRU_EXPORT])
    const lruNamespaces = new Set()
    const constInits = new Map()

    function _isLruCallee(callee) {
      if (!callee) {
        return false
      }
      if (callee.type === 'Identifier') {
        return lruNames.has(callee.name)
      }
      return Boolean(
        callee.type === 'MemberExpression'
        && !callee.computed
        && callee.object.type === 'Identifier'
        && lruNamespaces.has(callee.object.name)
        && callee.property.type === 'Identifier'
        && callee.property.name === LRU_EXPORT,
      )
    }

    return {
      ImportDeclaration(node) {
        if (node.source.value !== LRU_PKG || node.importKind === 'type') {
          return
        }
        for (const spec of node.specifiers) {
          if (spec.type === 'ImportSpecifier' && spec.imported.name === LRU_EXPORT) {
            lruNames.add(spec.local.name)
          } else if (spec.type === 'ImportDefaultSpecifier') {
            lruNames.add(spec.local.name)
          } else if (spec.type === 'ImportNamespaceSpecifier') {
            lruNamespaces.add(spec.local.name)
          }
        }
      },

      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && node.init) {
          constInits.set(node.id.name, node.init)
        }
        if (
          node.init
          && node.init.type === 'CallExpression'
          && node.init.callee.type === 'Identifier'
          && node.init.callee.name === 'require'
          && node.init.arguments[0]?.type === 'Literal'
          && node.init.arguments[0].value === LRU_PKG
        ) {
          if (node.id.type === 'Identifier') {
            lruNamespaces.add(node.id.name)
          } else if (node.id.type === 'ObjectPattern') {
            for (const prop of node.id.properties) {
              if (prop.type === 'Property' && _propKeyName(prop) === LRU_EXPORT && prop.value.type === 'Identifier') {
                lruNames.add(prop.value.name)
              }
            }
          }
        }
      },

      NewExpression(node) {
        if (!_isLruCallee(node.callee)) {
          return
        }
        const opts = _resolveObjectExpr(node.arguments[0], constInits)
        if (!opts) {
          context.report({ node, messageId: 'requireOptionsObject' })
          return
        }
        const props = new Map()
        for (const prop of opts.properties) {
          const name = _propKeyName(prop)
          if (name) {
            props.set(name, prop.value)
          }
        }
        const hasCap = props.has('max') || props.has('maxSize')
        const hasTtl = props.has('ttl')
        if (!hasCap || !hasTtl) {
          context.report({ node: opts, messageId: 'missingCapacityOrTtl' })
          return
        }
        if (props.has('fetchMethod')) {
          const missing = []
          if (!_isTrueLiteral(props.get('allowStaleOnFetchRejection'))) {
            missing.push('allowStaleOnFetchRejection: true')
          }
          if (!_isTrueLiteral(props.get('noDeleteOnFetchRejection'))) {
            missing.push('noDeleteOnFetchRejection: true')
          }
          if (missing.length > 0) {
            context.report({
              node: opts,
              messageId: 'missingFetchResilience',
              data: { missing: missing.join('、') },
            })
          }
        }
      },
    }
  },
}
