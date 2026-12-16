'use strict'

const ts = require('typescript')

/**
 * 禁止编写无意义的纯同名搬运映射函数（典型如把 Prisma select 结果逐字段照搬成结构完全一致的 Record）：
 * - 函数仅收 1 个参数且函数体只有一条 return（对象字面量或参数判空后返回对象字面量）；
 * - 返回对象（含判空后的嵌套子对象）逐一照搬了入参的全部属性，字段名完全相同、无任何转换/改名/过滤；
 * - 经 TypeScript 类型检查确认：入参类型本身已经直接兼容函数返回类型，可直接返回原对象。
 */

function _singleReturnExpr(fnNode) {
  if (!fnNode || !fnNode.body) return null
  if (fnNode.body.type !== 'BlockStatement') return fnNode.body
  if (fnNode.body.body.length !== 1) return null
  const stmt = fnNode.body.body[0]
  return stmt.type === 'ReturnStatement' && stmt.argument ? stmt.argument : null
}

function _matchesMemberPath(node, path) {
  if (!node || path.length === 0) return false
  if (path.length === 1) {
    return node.type === 'Identifier' && node.name === path[0]
  }
  return (
    node.type === 'MemberExpression'
    && !node.computed
    && !node.optional
    && node.property.type === 'Identifier'
    && node.property.name === path[path.length - 1]
    && _matchesMemberPath(node.object, path.slice(0, -1))
  )
}

function _isNullLiteral(node) {
  return Boolean(node && node.type === 'Literal' && node.value === null)
}

function _isUndefinedId(node) {
  return Boolean(node && node.type === 'Identifier' && node.name === 'undefined')
}

function _isTruthyGuard(testNode, path) {
  if (_matchesMemberPath(testNode, path)) return true
  if (testNode && testNode.type === 'BinaryExpression' && (testNode.operator === '!==' || testNode.operator === '!=')) {
    const leftMatches = _matchesMemberPath(testNode.left, path)
    const rightMatches = _matchesMemberPath(testNode.right, path)
    if (leftMatches && (_isNullLiteral(testNode.right) || _isUndefinedId(testNode.right))) return true
    if (rightMatches && (_isNullLiteral(testNode.left) || _isUndefinedId(testNode.left))) return true
  }
  return false
}

function _alternateMatchesNullable(altNode, unionType) {
  const allowsNull = Boolean(unionType.flags & ts.TypeFlags.Null)
    || (unionType.isUnion() && unionType.types.some((t) => Boolean(t.flags & ts.TypeFlags.Null)))
  const allowsUndefined = Boolean(unionType.flags & ts.TypeFlags.Undefined)
    || (unionType.isUnion() && unionType.types.some((t) => Boolean(t.flags & ts.TypeFlags.Undefined)))
  if (_isNullLiteral(altNode)) return allowsNull && !allowsUndefined
  if (_isUndefinedId(altNode)) return allowsUndefined && !allowsNull
  return false
}

function _propKeyName(prop) {
  if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init' || prop.method) return null
  if (prop.key.type === 'Identifier') return prop.key.name
  if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') return prop.key.value
  return null
}

function _isConcreteObjectType(type, checker) {
  if (!type) return false
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never | ts.TypeFlags.Void)) {
    return false
  }
  if (type.isUnion() || type.isIntersection()) {
    // 交叉类型仍可能有固定属性集合，联合类型跳过（非单一结构）
    if (type.isUnion()) return false
  }
  if (checker.getIndexInfosOfType(type).length > 0) return false
  const props = checker.getPropertiesOfType(type)
  return props.length > 0
}

function _matchesIdentityObject(objExpr, basePath, expectedType, checker, tsRefNode) {
  if (!objExpr || objExpr.type !== 'ObjectExpression') return false
  if (!_isConcreteObjectType(expectedType, checker)) return false

  const typeProps = checker.getPropertiesOfType(expectedType)
  if (objExpr.properties.length !== typeProps.length) return false

  const expectedNames = new Set(typeProps.map((p) => p.getName()))
  const seenNames = new Set()

  for (const prop of objExpr.properties) {
    const keyName = _propKeyName(prop)
    if (!keyName || !expectedNames.has(keyName) || seenNames.has(keyName)) return false
    seenNames.add(keyName)

    const nextPath = [...basePath, keyName]
    if (_matchesMemberPath(prop.value, nextPath)) continue

    if (prop.value.type === 'ObjectExpression') {
      const propSym = expectedType.getProperty(keyName)
      if (!propSym) return false
      const propType = checker.getTypeOfSymbolAtLocation(propSym, tsRefNode)
      if (!_matchesIdentityObject(prop.value, nextPath, propType, checker, tsRefNode)) {
        return false
      }
      continue
    }

    if (prop.value.type === 'ConditionalExpression' && _isTruthyGuard(prop.value.test, nextPath)) {
      const propSym = expectedType.getProperty(keyName)
      if (!propSym) return false
      const propType = checker.getTypeOfSymbolAtLocation(propSym, tsRefNode)
      if (!_alternateMatchesNullable(prop.value.alternate, propType)) return false
      const nonNullPropType = checker.getNonNullableType(propType)
      if (!_matchesIdentityObject(prop.value.consequent, nextPath, nonNullPropType, checker, tsRefNode)) {
        return false
      }
      continue
    }

    return false
  }

  return seenNames.size === expectedNames.size
}

function _matchesDestructuredIdentity(objExpr, patternNode, expectedType, checker) {
  if (!objExpr || objExpr.type !== 'ObjectExpression') return false
  if (!_isConcreteObjectType(expectedType, checker)) return false
  const typeProps = checker.getPropertiesOfType(expectedType)
  if (objExpr.properties.length !== typeProps.length) return false
  if (patternNode.properties.length !== typeProps.length) return false

  const boundNames = new Map()
  for (const prop of patternNode.properties) {
    const keyName = _propKeyName(prop)
    if (!keyName || prop.value.type !== 'Identifier') return false
    boundNames.set(keyName, prop.value.name)
  }

  const expectedNames = new Set(typeProps.map((p) => p.getName()))
  const seenNames = new Set()
  for (const prop of objExpr.properties) {
    const keyName = _propKeyName(prop)
    if (!keyName || !expectedNames.has(keyName) || seenNames.has(keyName)) return false
    if (prop.value.type !== 'Identifier' || prop.value.name !== boundNames.get(keyName)) return false
    seenNames.add(keyName)
  }
  return seenNames.size === expectedNames.size
}

function _functionLabel(fnNode) {
  if (fnNode.id && fnNode.id.name) return fnNode.id.name
  const parent = fnNode.parent
  if (parent && parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier') {
    return parent.id.name
  }
  if (parent && parent.type === 'MethodDefinition' && parent.key.type === 'Identifier') {
    return parent.key.name
  }
  if (parent && parent.type === 'Property' && parent.key.type === 'Identifier') {
    return parent.key.name
  }
  return '匿名函数'
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow identity object mapper functions that copy every field verbatim when the input type is already assignable to the return type',
    },
    schema: [],
    messages: {
      identityMapper:
        '函数「{{name}}」只是把入参「{{param}}」的全部字段同名原样照搬，且入参类型已直接兼容返回值，属于无意义的纯搬运映射；请直接返回原对象。',
    },
  },

  create(context) {
    const services = context.sourceCode.parserServices
    if (!services || !services.program || !services.esTreeNodeToTSNodeMap) {
      return {}
    }
    const checker = services.program.getTypeChecker()

    function _checkFunction(fnNode) {
      if (fnNode.async || fnNode.generator) return
      if (!fnNode.params || fnNode.params.length !== 1) return
      const param = fnNode.params[0]
      if (param.type !== 'Identifier' && param.type !== 'ObjectPattern') return

      const ret = _singleReturnExpr(fnNode)
      if (!ret) return
      if (ret.type !== 'ObjectExpression' && ret.type !== 'ConditionalExpression') return

      const tsFn = services.esTreeNodeToTSNodeMap.get(fnNode)
      if (!tsFn || !tsFn.parameters || tsFn.parameters.length !== 1) return
      const paramTs = tsFn.parameters[0]
      const paramType = checker.getTypeAtLocation(paramTs)

      const sig = checker.getSignatureFromDeclaration(tsFn)
      const returnType = tsFn.type
        ? checker.getTypeFromTypeNode(tsFn.type)
        : (sig ? checker.getReturnTypeOfSignature(sig) : null)
      if (!returnType || !checker.isTypeAssignableTo(paramType, returnType)) return

      let matched = false
      let paramLabel = '入参'
      if (param.type === 'ObjectPattern') {
        matched = _matchesDestructuredIdentity(ret, param, paramType, checker)
      } else {
        paramLabel = param.name
        if (ret.type === 'ObjectExpression') {
          matched = _matchesIdentityObject(ret, [param.name], paramType, checker, paramTs)
        } else if (ret.type === 'ConditionalExpression' && _isTruthyGuard(ret.test, [param.name])) {
          if (_alternateMatchesNullable(ret.alternate, paramType)) {
            const nonNullParam = checker.getNonNullableType(paramType)
            matched = _matchesIdentityObject(ret.consequent, [param.name], nonNullParam, checker, paramTs)
          }
        }
      }

      if (!matched) return

      const parent = fnNode.parent
      const reportNode = fnNode.id
        || (parent && parent.type === 'MethodDefinition' ? parent.key : fnNode)
      context.report({
        node: reportNode,
        messageId: 'identityMapper',
        data: { name: _functionLabel(fnNode), param: paramLabel },
      })
    }

    return {
      FunctionDeclaration: _checkFunction,
      FunctionExpression: _checkFunction,
      ArrowFunctionExpression: _checkFunction,
    }
  },
}
