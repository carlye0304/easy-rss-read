'use strict'

/**
 * 禁止在后端领域层（domains/*\/domain/）与应用层（domains/*\/application/）导出的纯数据模型中夹带函数或延迟求值回调字段：
 * - 拦截 export type X = { ..., fn?: () => T }（含联合/交叉类型里的对象字面量成员）；
 * - 在领域层同时拦截 export interface X { fn(): T } 与 export interface X { fn?: () => T }；
 *   （应用层的 TSInterfaceDeclaration 另由 server-no-store-port-interface 覆盖）；
 * - 顶层纯函数类型别名（如 export type Predicate = (x: T) => boolean）与未导出内部辅助参数袋放行。
 */

const path = require('path')

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _isDomainFile(filename, cwd) {
  if (!filename || filename === '<input>' || filename === '<text>') {
    return false
  }
  const rel = _toPosix(path.relative(cwd, filename))
  return rel.includes('/domain/')
}

function _containsFunctionType(typeNode) {
  if (!typeNode) {
    return false
  }
  if (typeNode.type === 'TSFunctionType') {
    return true
  }
  if (typeNode.type === 'TSParenthesizedType') {
    return _containsFunctionType(typeNode.typeAnnotation)
  }
  if (typeNode.type === 'TSUnionType' || typeNode.type === 'TSIntersectionType') {
    return typeNode.types.some(_containsFunctionType)
  }
  return false
}

function _memberName(member) {
  if (!member.key) {
    return '(anonymous)'
  }
  if (member.key.type === 'Identifier') {
    return member.key.name
  }
  if (member.key.type === 'Literal') {
    return String(member.key.value)
  }
  return '(computed)'
}

function _collectFnMembers(members, out) {
  for (const member of members || []) {
    if (member.type === 'TSMethodSignature') {
      out.push({ node: member.key || member, field: _memberName(member) })
    } else if (
      member.type === 'TSPropertySignature'
      && _containsFunctionType(member.typeAnnotation?.typeAnnotation)
    ) {
      out.push({ node: member.key || member, field: _memberName(member) })
    }
  }
}

function _walkObjectType(typeNode, out) {
  if (!typeNode) {
    return
  }
  if (typeNode.type === 'TSTypeLiteral') {
    _collectFnMembers(typeNode.members, out)
    return
  }
  if (typeNode.type === 'TSParenthesizedType') {
    _walkObjectType(typeNode.typeAnnotation, out)
    return
  }
  if (typeNode.type === 'TSUnionType' || typeNode.type === 'TSIntersectionType') {
    for (const part of typeNode.types) {
      _walkObjectType(part, out)
    }
  }
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow function or thunk fields in exported domain/application data types and domain interfaces',
    },
    schema: [],
    messages: {
      noDtoFunction:
        '导出的数据模型「{{typeName}}」禁止声明函数/回调字段「{{field}}」；请保持模型为纯数据，不要把延迟求值闭包或回调挂在数据结构上。',
    },
  },

  create(context) {
    const checkExportedInterfaces = _isDomainFile(context.filename, context.cwd)

    return {
      ExportNamedDeclaration(node) {
        const decl = node.declaration
        if (!decl) {
          return
        }
        if (decl.type === 'TSTypeAliasDeclaration' && decl.id) {
          const hits = []
          _walkObjectType(decl.typeAnnotation, hits)
          for (const hit of hits) {
            context.report({
              node: hit.node,
              messageId: 'noDtoFunction',
              data: { typeName: decl.id.name, field: hit.field },
            })
          }
          return
        }
        if (checkExportedInterfaces && decl.type === 'TSInterfaceDeclaration' && decl.id) {
          const hits = []
          _collectFnMembers(decl.body?.body, hits)
          for (const hit of hits) {
            context.report({
              node: hit.node,
              messageId: 'noDtoFunction',
              data: { typeName: decl.id.name, field: hit.field },
            })
          }
        }
      },
    }
  },
}
