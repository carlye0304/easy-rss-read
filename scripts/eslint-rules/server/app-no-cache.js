'use strict'

/**
 * 禁止在后端应用层（domains/*\/application/）与接口入口（functions/）私藏进程内缓存：
 * 1. 禁止引入 lru-cache 或构造 new LRUCache(...)；
 * 2. 禁止使用 new WeakMap(...) / new WeakSet(...) 挂靠隐式内存缓存；
 * 3. 禁止在模块顶层声明可变 Map/Set（空初始化或调用 .set/.add/.delete/.clear）；
 *    仅做静态查表的只读常量表（带初始数据且无任何写调用）放行。
 * 所有进程内缓存须统一收口到 infrastructure/ 并由 bounded-lru-cache 管控容量与过期时间。
 */

const CACHE_PKGS = new Set(['lru-cache'])
const WEAK_CACHE_CTORS = new Set(['WeakMap', 'WeakSet'])
const MUTABLE_COLL_CTORS = new Set(['Map', 'Set'])
const MUTATING_METHODS = new Set(['set', 'add', 'delete', 'clear'])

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

function _isRequireOf(node, pkgSet) {
  return (
    node.type === 'CallExpression'
    && node.callee.type === 'Identifier'
    && node.callee.name === 'require'
    && node.arguments.length === 1
    && node.arguments[0].type === 'Literal'
    && typeof node.arguments[0].value === 'string'
    && pkgSet.has(node.arguments[0].value)
  )
}

function _ctorName(newExpr) {
  if (!newExpr || newExpr.type !== 'NewExpression') {
    return null
  }
  if (newExpr.callee.type === 'Identifier') {
    return newExpr.callee.name
  }
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow in-process caches (LRUCache, WeakMap/WeakSet, mutable module-level Map/Set) in backend application and function layers',
    },
    schema: [],
    messages: {
      noLruCache:
        '应用层与接口层禁止直接使用 lru-cache；进程内缓存须统一收口到 infrastructure/ 并由 bounded-lru-cache 管控容量与 TTL。',
      noWeakCache:
        '应用层与接口层禁止使用 {{ctor}} 私藏进程内缓存；需要缓存请收口到 infrastructure/ 并显式声明容量与过期时间。',
      noMutableTopLevelCollection:
        '应用层与接口层禁止在模块顶层声明可变 {{ctor}}「{{name}}」充当内存缓存；只读查表请带初始值且不要修改，需要缓存请收口到 infrastructure/。',
    },
  },

  create(context) {
    const topLevelColls = new Map()
    const mutatedNames = new Set()

    function _collectTopLevelDecl(declStmt) {
      if (!declStmt || declStmt.type !== 'VariableDeclaration') {
        return
      }
      for (const decl of declStmt.declarations) {
        if (decl.id.type !== 'Identifier' || !decl.init) {
          continue
        }
        const init = _unwrapExpr(decl.init)
        const ctor = _ctorName(init)
        if (!ctor || !MUTABLE_COLL_CTORS.has(ctor)) {
          continue
        }
        topLevelColls.set(decl.id.name, {
          node: decl.id,
          ctor,
          isEmpty: (init.arguments || []).length === 0,
        })
      }
    }

    return {
      Program(programNode) {
        for (const stmt of programNode.body) {
          if (stmt.type === 'VariableDeclaration') {
            _collectTopLevelDecl(stmt)
          } else if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) {
            _collectTopLevelDecl(stmt.declaration)
          }
        }
      },

      ImportDeclaration(node) {
        if (typeof node.source?.value === 'string' && CACHE_PKGS.has(node.source.value)) {
          context.report({ node, messageId: 'noLruCache' })
        }
      },

      NewExpression(node) {
        const ctor = _ctorName(node)
        if (!ctor) {
          return
        }
        if (ctor === 'LRUCache') {
          context.report({ node, messageId: 'noLruCache' })
        } else if (WEAK_CACHE_CTORS.has(ctor)) {
          context.report({ node, messageId: 'noWeakCache', data: { ctor } })
        }
      },

      CallExpression(node) {
        if (_isRequireOf(node, CACHE_PKGS)) {
          context.report({ node, messageId: 'noLruCache' })
          return
        }
        const callee = node.callee
        if (
          callee.type === 'MemberExpression'
          && !callee.computed
          && callee.object.type === 'Identifier'
          && callee.property.type === 'Identifier'
          && MUTATING_METHODS.has(callee.property.name)
          && topLevelColls.has(callee.object.name)
        ) {
          mutatedNames.add(callee.object.name)
        }
      },

      'Program:exit'() {
        for (const [name, info] of topLevelColls) {
          if (info.isEmpty || mutatedNames.has(name)) {
            context.report({
              node: info.node,
              messageId: 'noMutableTopLevelCollection',
              data: { ctor: info.ctor, name },
            })
          }
        }
      },
    }
  },
}
