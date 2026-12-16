'use strict'

/**
 * 禁止在后端业务用例和接口函数中再写「*Deps 接口 + DEFAULT_DEPS + overrides/deps 入参」这类
 * 仅服务单测的依赖注入袋；生产代码直接 import 调用顶层函数，单测用 Jest mock 拦截外部边界。
 */

function _isDepsName(name) {
  return name === 'Deps' || name.endsWith('Deps')
}

function _isDefaultDepsVar(name) {
  return name === 'DEFAULT_DEPS' || name.endsWith('_DEPS')
}

function _hasDepsTypeRef(node) {
  if (!node || typeof node !== 'object') {
    return false
  }
  if (node.type === 'TSTypeReference') {
    if (node.typeName.type === 'Identifier' && _isDepsName(node.typeName.name)) {
      return true
    }
    if (
      node.typeName.type === 'TSQualifiedName'
      && node.typeName.right.type === 'Identifier'
      && _isDepsName(node.typeName.right.name)
    ) {
      return true
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') {
      continue
    }
    const val = node[key]
    if (Array.isArray(val)) {
      for (const item of val) {
        if (_hasDepsTypeRef(item)) {
          return true
        }
      }
    } else if (_hasDepsTypeRef(val)) {
      return true
    }
  }
  return false
}

function _isTopLevelFunction(node) {
  const parent = node.parent
  if (!parent) {
    return false
  }
  if (
    parent.type === 'Program'
    || parent.type === 'ExportNamedDeclaration'
    || parent.type === 'ExportDefaultDeclaration'
  ) {
    return true
  }
  if (parent.type === 'VariableDeclarator') {
    const decl = parent.parent
    if (!decl || decl.type !== 'VariableDeclaration') {
      return false
    }
    const owner = decl.parent
    return Boolean(
      owner
      && (owner.type === 'Program' || owner.type === 'ExportNamedDeclaration'),
    )
  }
  return false
}

function _checkParams(context, fnNode) {
  if (!_isTopLevelFunction(fnNode)) {
    return
  }
  for (const rawParam of fnNode.params) {
    const param = rawParam.type === 'AssignmentPattern' ? rawParam.left : rawParam
    if (param.type !== 'Identifier') {
      continue
    }
    if (
      param.name === 'deps'
      || param.name === 'overrides'
      || _hasDepsTypeRef(param.typeAnnotation)
    ) {
      context.report({
        node: param,
        messageId: 'noDepsParam',
        data: { param: param.name },
      })
    }
  }
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow test-only *Deps interfaces, DEFAULT_DEPS bags, and deps/overrides params in server-node',
    },
    schema: [],
    messages: {
      noDepsType:
        '禁止在业务用例中定义「{{name}}」依赖注入袋类型；请直接 import 顶层模块函数，单测用 Jest mock 拦截外部边界。',
      noDefaultDeps:
        '禁止定义「{{name}}」默认依赖集合来迁就函数入参注入；请直接调用模块顶层函数。',
      noDepsParam:
        '禁止在业务函数签名中通过参数「{{param}}」注入依赖或单测 overrides；请直接 import 调用并在单测中用 Jest mock。',
    },
  },

  create(context) {
    return {
      TSInterfaceDeclaration(node) {
        if (node.id && _isDepsName(node.id.name)) {
          context.report({
            node: node.id,
            messageId: 'noDepsType',
            data: { name: node.id.name },
          })
        }
      },
      TSTypeAliasDeclaration(node) {
        if (node.id && _isDepsName(node.id.name)) {
          context.report({
            node: node.id,
            messageId: 'noDepsType',
            data: { name: node.id.name },
          })
        }
      },
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && _isDefaultDepsVar(node.id.name)) {
          context.report({
            node: node.id,
            messageId: 'noDefaultDeps',
            data: { name: node.id.name },
          })
        }
      },
      FunctionDeclaration(node) {
        _checkParams(context, node)
      },
      FunctionExpression(node) {
        _checkParams(context, node)
      },
      ArrowFunctionExpression(node) {
        _checkParams(context, node)
      },
    }
  },
}
