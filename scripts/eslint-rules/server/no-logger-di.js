'use strict'

/**
 * 禁止在后端业务层与路由层通过构造函数、参数或 TS 字段注入 logger，统一改用 shared/platform/logger 的 log 与 logField（永久零基线）。
 */

function _isLoggerType(typeNode) {
  if (!typeNode) {
    return false
  }
  if (typeNode.type === 'TSTypeReference' && typeNode.typeName?.type === 'Identifier') {
    if (typeNode.typeName.name === 'Logger') {
      return true
    }
    if (typeNode.typeName.name === 'Pick') {
      const firstArg = typeNode.typeArguments?.params?.[0] ?? typeNode.typeParameters?.params?.[0]
      return _isLoggerType(firstArg)
    }
  }
  return false
}

function _propKeyName(key) {
  if (!key) {
    return null
  }
  if (key.type === 'Identifier') {
    return key.name
  }
  if (key.type === 'Literal' && typeof key.value === 'string') {
    return key.value
  }
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow injecting logger into backend layers; use shared/platform/logger log and logField instead (zero baseline)',
    },
    schema: [],
    messages: {
      noLoggerDi: '后端禁止通过构造函数、参数或字段注入 logger，请直接使用 shared/platform/logger 的 log / logField。',
    },
  },

  create(context) {
    function _checkParam(param) {
      if (!param) {
        return
      }
      const inner = param.type === 'TSParameterProperty'
        ? param.parameter
        : param.type === 'AssignmentPattern'
          ? param.left
          : param

      if (inner.type === 'Identifier') {
        if (inner.name === 'logger' || _isLoggerType(inner.typeAnnotation?.typeAnnotation)) {
          context.report({ node: inner, messageId: 'noLoggerDi' })
        }
        return
      }
      if (inner.type === 'ObjectPattern') {
        for (const prop of inner.properties) {
          if (prop.type === 'Property' && _propKeyName(prop.key) === 'logger') {
            context.report({ node: prop, messageId: 'noLoggerDi' })
          }
        }
      }
    }

    function _checkFn(node) {
      for (const param of node.params) {
        _checkParam(param)
      }
    }

    return {
      FunctionDeclaration: _checkFn,
      FunctionExpression: _checkFn,
      ArrowFunctionExpression: _checkFn,
      TSPropertySignature(node) {
        if (
          _propKeyName(node.key) === 'logger'
          || _isLoggerType(node.typeAnnotation?.typeAnnotation)
        ) {
          context.report({ node, messageId: 'noLoggerDi' })
        }
      },
    }
  },
}
