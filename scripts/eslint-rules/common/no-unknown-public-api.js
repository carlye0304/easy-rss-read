'use strict'

/**
 * 约束 TypeScript 公开 API 签名禁止泄漏裸 unknown，强制把脏数据清洗守在系统外边界：
 * - mode: 'strict'（用于 store/、services/session/、services/http/、services/api/ 的 endpoint/req/resp/model）：
 *   禁止导出函数、公开类方法/字段、导出类型与导出变量的类型注解出现 unknown（函数体内局部收窄与 catch 豁免）；
 * - mode: 'return-only'（用于 router/、util/、services/api/*\/util/ 等边界解析层）：
 *   允许入参接收 unknown 用于收窄，但禁止导出函数与公开类方法的返回值出现 unknown。
 */

function _readKeyName(node, computed) {
  if (!node) {
    return null
  }
  if (computed) {
    return node.type === 'Literal' && typeof node.value === 'string' ? node.value : null
  }
  if (node.type === 'Identifier') {
    return node.name
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value
  }
  return null
}

function _paramTypeNode(param) {
  if (!param) {
    return null
  }
  if (param.type === 'AssignmentPattern') {
    return _paramTypeNode(param.left)
  }
  if (param.type === 'TSParameterProperty') {
    return _paramTypeNode(param.parameter)
  }
  return param.typeAnnotation || null
}

function _collectUnknownNodes(rootNode, visitorKeys, out = []) {
  if (!rootNode || typeof rootNode !== 'object') {
    return out
  }
  if (rootNode.type === 'TSUnknownKeyword') {
    out.push(rootNode)
    return out
  }
  const keys = visitorKeys[rootNode.type] || []
  for (const key of keys) {
    const child = rootNode[key]
    if (Array.isArray(child)) {
      for (const item of child) {
        _collectUnknownNodes(item, visitorKeys, out)
      }
    } else if (child && typeof child.type === 'string') {
      _collectUnknownNodes(child, visitorKeys, out)
    }
  }
  return out
}

function _isFunctionLike(node) {
  return Boolean(
    node
    && (
      node.type === 'FunctionDeclaration'
      || node.type === 'FunctionExpression'
      || node.type === 'ArrowFunctionExpression'
      || node.type === 'TSFunctionType'
    ),
  )
}

function _unwrapValue(node) {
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

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: '禁止公开 API 签名泄漏 unknown，强制在系统入口边界完成类型收窄',
    },
    schema: [
      {
        type: 'object',
        properties: {
          mode: {
            enum: ['strict', 'return-only'],
          },
          checkInternalFunctions: {
            type: 'boolean',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unknownInParam:
        '函数或方法的入参禁止使用 unknown，请先在外部边界收窄为具体类型后再传入。',
      unknownInReturn:
        '函数或方法的返回值禁止出现 unknown，请返回明确收窄后的业务类型。',
      unknownInPublicType:
        '公开类字段、导出类型或导出变量的类型签名禁止出现 unknown，请声明明确结构或具体类型。',
    },
  },

  create(context) {
    const mode = context.options[0]?.mode || 'strict'
    const isStrict = mode === 'strict'
    const checkInternalFunctions = Boolean(context.options[0]?.checkInternalFunctions)
    const visitorKeys = context.sourceCode.visitorKeys
    const reported = new Set()

    function _reportTypeTree(typeNode, messageId) {
      if (!typeNode) {
        return
      }
      for (const hit of _collectUnknownNodes(typeNode, visitorKeys)) {
        if (!reported.has(hit)) {
          reported.add(hit)
          context.report({ node: hit, messageId })
        }
      }
    }

    function _checkFnSignature(fnNode) {
      if (!fnNode) {
        return
      }
      if (isStrict && Array.isArray(fnNode.params)) {
        for (const param of fnNode.params) {
          _reportTypeTree(_paramTypeNode(param), 'unknownInParam')
        }
      }
      _reportTypeTree(fnNode.returnType, 'unknownInReturn')
    }

    function _checkExportedDecl(decl) {
      if (!decl) {
        return
      }
      if (decl.type === 'FunctionDeclaration') {
        _checkFnSignature(decl)
        return
      }
      if (decl.type === 'VariableDeclaration') {
        for (const d of decl.declarations) {
          const idType = d.id && d.id.typeAnnotation ? d.id.typeAnnotation.typeAnnotation : null
          const init = _unwrapValue(d.init)
          if (_isFunctionLike(init)) {
            _checkFnSignature(init)
          } else if (idType && idType.type === 'TSFunctionType') {
            _checkFnSignature(idType)
          } else if (isStrict && idType) {
            _reportTypeTree(idType, 'unknownInPublicType')
          }
        }
        return
      }
      if (isStrict && (decl.type === 'TSInterfaceDeclaration' || decl.type === 'TSTypeAliasDeclaration')) {
        _reportTypeTree(decl, 'unknownInPublicType')
      }
    }

    function _isPublicClassMember(member) {
      if (member.accessibility === 'private' || member.accessibility === 'protected') {
        return false
      }
      if (member.key && member.key.type === 'PrivateIdentifier') {
        return false
      }
      const name = _readKeyName(member.key, member.computed)
      if (name && name.startsWith('_')) {
        return false
      }
      return true
    }

    return {
      Program(programNode) {
        const localDecls = new Map()
        for (const stmt of programNode.body) {
          if (stmt.type === 'FunctionDeclaration' && stmt.id) {
            localDecls.set(stmt.id.name, stmt)
          } else if (stmt.type === 'VariableDeclaration') {
            for (const d of stmt.declarations) {
              if (d.id.type === 'Identifier') {
                localDecls.set(d.id.name, { type: 'VariableDeclaration', declarations: [d] })
              }
            }
          } else if (
            (stmt.type === 'TSInterfaceDeclaration' || stmt.type === 'TSTypeAliasDeclaration')
            && stmt.id
          ) {
            localDecls.set(stmt.id.name, stmt)
          }
        }

        for (const stmt of programNode.body) {
          if (stmt.type === 'ExportNamedDeclaration') {
            if (stmt.declaration) {
              _checkExportedDecl(stmt.declaration)
            }
            if (!stmt.source && Array.isArray(stmt.specifiers)) {
              for (const spec of stmt.specifiers) {
                if (spec.type === 'ExportSpecifier' && spec.local && localDecls.has(spec.local.name)) {
                  _checkExportedDecl(localDecls.get(spec.local.name))
                }
              }
            }
          } else if (stmt.type === 'ExportDefaultDeclaration') {
            if (stmt.declaration) {
              if (_isFunctionLike(stmt.declaration)) {
                _checkFnSignature(stmt.declaration)
              } else if (stmt.declaration.type === 'Identifier' && localDecls.has(stmt.declaration.name)) {
                _checkExportedDecl(localDecls.get(stmt.declaration.name))
              }
            }
          }
        }
      },

      ClassBody(bodyNode) {
        for (const member of bodyNode.body) {
          const isPublic = _isPublicClassMember(member)
          if (!isPublic && !checkInternalFunctions) {
            continue
          }
          if (member.type === 'MethodDefinition') {
            if (member.kind === 'constructor' && !isStrict) {
              continue
            }
            if (member.kind === 'set') {
              if (isStrict && member.value) {
                _checkFnSignature(member.value)
              }
              continue
            }
            if (member.value) {
              _checkFnSignature(member.value)
            }
          } else if (isPublic && isStrict && member.type === 'PropertyDefinition') {
            const init = _unwrapValue(member.value)
            if (_isFunctionLike(init)) {
              _checkFnSignature(init)
            } else if (member.typeAnnotation) {
              _reportTypeTree(member.typeAnnotation, 'unknownInPublicType')
            }
          }
        }
      },
      ':function'(fnNode) {
        if (!checkInternalFunctions) {
          return
        }
        _checkFnSignature(fnNode)
      },
      'TSFunctionType, TSMethodSignature'(typeFnNode) {
        if (!checkInternalFunctions) {
          return
        }
        _checkFnSignature(typeFnNode)
      },
    }
  },
}
