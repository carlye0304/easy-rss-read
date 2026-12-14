'use strict'

/**
 * 禁止导出函数、导出类公开成员或导出类型声明的签名引用本文件未 export 的局部 type / interface，
 * 避免调用方在 TypeScript 里无法导入并使用这些公开类型。
 */

function _collectLocalPrivateTypes(program) {
  const privateTypes = new Set()
  for (const stmt of program.body) {
    if (stmt.type === 'TSInterfaceDeclaration' || stmt.type === 'TSTypeAliasDeclaration') {
      privateTypes.add(stmt.id.name)
    }
  }
  return privateTypes
}

function _collectTypeParamNames(node) {
  const names = new Set()
  const params = node && node.typeParameters && Array.isArray(node.typeParameters.params)
    ? node.typeParameters.params
    : []
  for (const param of params) {
    if (param && param.name && param.name.name) {
      names.add(param.name.name)
    }
  }
  return names
}

function _walkTypeNode(node, visitorKeys, onRef) {
  if (!node || typeof node !== 'object') {
    return
  }
  if (node.type === 'TSTypeReference' && node.typeName && node.typeName.type === 'Identifier') {
    onRef(node.typeName)
  }
  if (node.type === 'TSInterfaceHeritage' && node.expression && node.expression.type === 'Identifier') {
    onRef(node.expression)
  }
  const keys = visitorKeys[node.type] || []
  for (const key of keys) {
    const value = node[key]
    if (Array.isArray(value)) {
      for (const item of value) {
        _walkTypeNode(item, visitorKeys, onRef)
      }
    } else if (value && typeof value === 'object' && value.type) {
      _walkTypeNode(value, visitorKeys, onRef)
    }
  }
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: '禁止导出的函数、类公开成员或类型签名引用本文件未导出的局部 interface / type',
    },
    schema: [],
    messages: {
      unexportedType:
        '公开导出的签名引用了本文件未导出的局部类型「{{name}}」，请为「{{name}}」补充 export（或在内部类型层拆清）。',
    },
  },
  create(context) {
    const visitorKeys = context.sourceCode.visitorKeys
    let privateTypes = new Set()

    function _checkTypeTree(typeNode, shadowed = new Set()) {
      if (!typeNode) {
        return
      }
      _walkTypeNode(typeNode, visitorKeys, (idNode) => {
        if (!shadowed.has(idNode.name) && privateTypes.has(idNode.name)) {
          context.report({
            node: idNode,
            messageId: 'unexportedType',
            data: { name: idNode.name },
          })
        }
      })
    }

    function _checkFunctionLike(fnNode, inheritedShadowed = new Set()) {
      const shadowed = new Set([...inheritedShadowed, ..._collectTypeParamNames(fnNode)])
      for (const param of fnNode.params || []) {
        const target = param.type === 'AssignmentPattern' ? param.left : param
        if (target && target.typeAnnotation) {
          _checkTypeTree(target.typeAnnotation, shadowed)
        }
      }
      if (fnNode.returnType) {
        _checkTypeTree(fnNode.returnType, shadowed)
      }
    }

    function _checkClass(clsNode) {
      const classShadowed = _collectTypeParamNames(clsNode)
      for (const member of clsNode.body.body || []) {
        if (member.accessibility === 'private' || member.accessibility === 'protected') {
          continue
        }
        if (member.type === 'MethodDefinition' && member.value) {
          _checkFunctionLike(member.value, classShadowed)
        } else if (member.type === 'PropertyDefinition' && member.typeAnnotation) {
          _checkTypeTree(member.typeAnnotation, classShadowed)
        }
      }
    }

    return {
      Program(node) {
        privateTypes = _collectLocalPrivateTypes(node)
      },
      ExportNamedDeclaration(node) {
        if (!node.declaration || privateTypes.size === 0) {
          return
        }
        const decl = node.declaration
        if (decl.type === 'FunctionDeclaration') {
          _checkFunctionLike(decl)
          return
        }
        if (decl.type === 'TSInterfaceDeclaration') {
          const shadowed = _collectTypeParamNames(decl)
          for (const ext of decl.extends || []) {
            _checkTypeTree(ext, shadowed)
          }
          _checkTypeTree(decl.body, shadowed)
          return
        }
        if (decl.type === 'TSTypeAliasDeclaration') {
          _checkTypeTree(decl.typeAnnotation, _collectTypeParamNames(decl))
          return
        }
        if (decl.type === 'ClassDeclaration') {
          _checkClass(decl)
          return
        }
        if (decl.type === 'VariableDeclaration') {
          for (const item of decl.declarations) {
            if (item.id && item.id.typeAnnotation) {
              _checkTypeTree(item.id.typeAnnotation)
            }
            if (
              item.init
              && (item.init.type === 'ArrowFunctionExpression' || item.init.type === 'FunctionExpression')
            ) {
              _checkFunctionLike(item.init)
            }
          }
        }
      },
    }
  },
}
