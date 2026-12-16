'use strict'

/**
 * 约束后端所有出站 HTTP / COS 客户端必须显式配置超时，并禁止跨 realm 不安全的超时异常判断：
 * 1. fetchMissingSignal：直接调用 fetch() / globalThis.fetch() 必须传入含 signal 的配置对象；
 * 2. axiosMissingTimeout：调用 axios.create(...) 必须显式传入 timeout；
 * 3. cosMissingTimeout：通过 cos-nodejs-sdk-v5 构造 new COS(...) 必须显式传入 Timeout；
 * 4. crossRealmTimeoutCheck：禁止把 `err instanceof Error` 与 TimeoutError/AbortError 名称判断写在同一条件里，
 *    Node/Jest 跨 realm 下 DOMException 的 instanceof Error 可能为 false，请用 zod 读取 name 或 types.isNativeError()。
 */

const COS_SDK_PKG = 'cos-nodejs-sdk-v5'
const TIMEOUT_NAMES = new Set(['TimeoutError', 'AbortError'])
const TIMEOUT_HINT_WORDS = ['TIMEOUT', 'ABORT']
const EQ_OPS = new Set(['===', '=='])

function _isStaticMember(node, objName, propName) {
  return Boolean(
    node
    && node.type === 'MemberExpression'
    && !node.computed
    && node.object.type === 'Identifier'
    && node.object.name === objName
    && node.property.type === 'Identifier'
    && node.property.name === propName,
  )
}

function _hasObjectProp(objNode, propName) {
  if (!objNode || objNode.type !== 'ObjectExpression') {
    return true
  }
  for (const prop of objNode.properties) {
    if (prop.type === 'SpreadElement') {
      return true
    }
    if (prop.type !== 'Property' || prop.computed) {
      continue
    }
    if (prop.key.type === 'Identifier' && prop.key.name === propName) {
      return true
    }
    if (prop.key.type === 'Literal' && prop.key.value === propName) {
      return true
    }
  }
  return false
}

function _findInstanceofErrorIdent(node) {
  if (!node) {
    return null
  }
  if (
    node.type === 'BinaryExpression'
    && node.operator === 'instanceof'
    && node.left.type === 'Identifier'
    && node.right.type === 'Identifier'
    && node.right.name === 'Error'
  ) {
    return node.left.name
  }
  if (node.type === 'LogicalExpression' && node.operator === '&&') {
    return _findInstanceofErrorIdent(node.left) || _findInstanceofErrorIdent(node.right)
  }
  return null
}

function _isTimeoutTargetExpr(node) {
  if (!node) {
    return false
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return TIMEOUT_NAMES.has(node.value)
  }
  if (node.type === 'Identifier') {
    const upper = node.name.toUpperCase()
    return TIMEOUT_HINT_WORDS.some((word) => upper.includes(word))
  }
  return false
}

function _containsTimeoutNameCheck(node, identName) {
  if (!node) {
    return false
  }
  if (node.type === 'BinaryExpression' && EQ_OPS.has(node.operator)) {
    const leftIsName = _isStaticMember(node.left, identName, 'name')
    const rightIsName = _isStaticMember(node.right, identName, 'name')
    if (leftIsName && _isTimeoutTargetExpr(node.right)) {
      return true
    }
    if (rightIsName && _isTimeoutTargetExpr(node.left)) {
      return true
    }
  }
  if (node.type === 'LogicalExpression') {
    return _containsTimeoutNameCheck(node.left, identName)
      || _containsTimeoutNameCheck(node.right, identName)
  }
  return false
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require explicit timeout/signal on outbound fetch, axios.create, and COS clients, and disallow cross-realm-unsafe instanceof Error timeout checks',
    },
    schema: [],
    messages: {
      fetchMissingSignal:
        '出站 fetch() 必须显式传入含 signal（如 AbortSignal.timeout(...)）的配置对象，禁止发起无超时上限的网络请求。',
      axiosMissingTimeout:
        'axios.create() 必须显式传入 timeout 配置，禁止创建无超时上限的 HTTP 客户端。',
      cosMissingTimeout:
        'new COS() 必须显式传入 Timeout 配置（SDK 默认 0 表示永不超时）。',
      crossRealmTimeoutCheck:
        '不要用 `{{name}} instanceof Error` 搭配 TimeoutError/AbortError 判定超时：AbortSignal.timeout() 抛出的 DOMException 在跨 realm 环境下 instanceof Error 可能为 false，请改用 zod 读取 name 或 types.isNativeError()。',
    },
  },

  create(context) {
    const cosCtors = new Set()

    return {
      ImportDeclaration(node) {
        if (!node.source || node.source.value !== COS_SDK_PKG) {
          return
        }
        for (const spec of node.specifiers) {
          if (spec.local && spec.local.type === 'Identifier') {
            cosCtors.add(spec.local.name)
          }
        }
      },

      VariableDeclarator(node) {
        if (
          node.id.type === 'Identifier'
          && node.init
          && node.init.type === 'CallExpression'
          && node.init.callee.type === 'Identifier'
          && node.init.callee.name === 'require'
          && node.init.arguments.length === 1
          && node.init.arguments[0].type === 'Literal'
          && node.init.arguments[0].value === COS_SDK_PKG
        ) {
          cosCtors.add(node.id.name)
        }
      },

      CallExpression(node) {
        const isFetch = (node.callee.type === 'Identifier' && node.callee.name === 'fetch')
          || _isStaticMember(node.callee, 'globalThis', 'fetch')
        if (isFetch) {
          if (node.arguments.length < 2 || !_hasObjectProp(node.arguments[1], 'signal')) {
            context.report({ node, messageId: 'fetchMissingSignal' })
          }
          return
        }

        if (_isStaticMember(node.callee, 'axios', 'create')) {
          if (node.arguments.length < 1 || !_hasObjectProp(node.arguments[0], 'timeout')) {
            context.report({ node, messageId: 'axiosMissingTimeout' })
          }
        }
      },

      NewExpression(node) {
        if (node.callee.type !== 'Identifier' || !cosCtors.has(node.callee.name)) {
          return
        }
        if (node.arguments.length < 1 || !_hasObjectProp(node.arguments[0], 'Timeout')) {
          context.report({ node, messageId: 'cosMissingTimeout' })
        }
      },

      LogicalExpression(node) {
        if (node.operator !== '&&') {
          return
        }
        const leftErr = _findInstanceofErrorIdent(node.left)
        if (leftErr && _containsTimeoutNameCheck(node.right, leftErr)) {
          context.report({
            node,
            messageId: 'crossRealmTimeoutCheck',
            data: { name: leftErr },
          })
          return
        }
        const rightErr = _findInstanceofErrorIdent(node.right)
        if (rightErr && _containsTimeoutNameCheck(node.left, rightErr)) {
          context.report({
            node,
            messageId: 'crossRealmTimeoutCheck',
            data: { name: rightErr },
          })
        }
      },
    }
  },
}
