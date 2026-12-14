'use strict'

const ts = require('typescript')

const MAX_FIELDS = 3
const MAX_LINES = 2
const BROAD_TYPES = new Set(['Object', 'Function'])
const SCALAR_TYPES = new Set([
  ts.SyntaxKind.BigIntKeyword,
  ts.SyntaxKind.BooleanKeyword,
  ts.SyntaxKind.NeverKeyword,
  ts.SyntaxKind.NumberKeyword,
  ts.SyntaxKind.StringKeyword,
  ts.SyntaxKind.SymbolKeyword,
  ts.SyntaxKind.UndefinedKeyword,
  ts.SyntaxKind.VoidKeyword,
])

function hasNamedType(type) {
  if (!type) return false
  if (ts.isParenthesizedTypeNode(type)) return hasNamedType(type.type)
  if (ts.isUnionTypeNode(type)) {
    const results = type.types.filter(part => !ts.isLiteralTypeNode(part) && !SCALAR_TYPES.has(part.kind))
    return results.length > 0 && results.every(hasNamedType)
  }
  if (!ts.isTypeReferenceNode(type)) return false
  const name = type.typeName
  if (ts.isIdentifier(name) && (name.text === 'Promise' || name.text === 'PromiseLike')) {
    return hasNamedType(type.typeArguments?.[0])
  }
  return !ts.isIdentifier(name) || !BROAD_TYPES.has(name.text)
}

function declaredType(decl, checker) {
  if (!ts.isVariableDeclaration(decl)) return
  const type = decl.type ?? ts.getJSDocType(decl)
  return type && checker.getTypeFromTypeNode(type)
}

function declaredFnType(fn, checker) {
  const parent = fn.parent
  if (ts.isVariableDeclaration(parent)) return declaredType(parent, checker)

  const member = ts.isMethodDeclaration(fn) ? fn : parent
  if (!ts.isMethodDeclaration(member) && !ts.isPropertyAssignment(member)) return
  const { name, parent: object } = member
  if (!ts.isObjectLiteralExpression(object)) return
  if (!ts.isIdentifier(name) && !ts.isStringLiteral(name) && !ts.isNumericLiteral(name)) return
  const property = declaredType(object.parent, checker)?.getProperty(name.text)
  return property && checker.getTypeOfSymbolAtLocation(property, member)
}

function hasNamedReturn(fn, checker) {
  const annotation = fn.type ?? ts.getJSDocReturnType(fn)
  if (annotation) return hasNamedType(annotation)

  const type = declaredFnType(fn, checker)
  if (!type) return false
  const signatures = checker.getNonNullableType(type).getCallSignatures()
  return signatures.length > 0 && signatures.every(signature => hasNamedType(signature.getDeclaration()?.type))
}

function localInit(expr, owner, checker) {
  const decl = checker.getSymbolAtLocation(expr)?.valueDeclaration
  if (!decl || !ts.isVariableDeclaration(decl) || !ts.isVariableDeclarationList(decl.parent)) return
  if (!(decl.parent.flags & ts.NodeFlags.Const) || ts.findAncestor(decl.parent, ts.isFunctionLike) !== owner) return
  if (hasNamedType(decl.type ?? ts.getJSDocType(decl))) return
  return decl.initializer
}

function* returnObjects(expr, owner, checker, seen) {
  if (!expr || seen.has(expr)) return
  seen.add(expr)

  if (ts.isObjectLiteralExpression(expr)) {
    yield expr
  } else if (ts.isIdentifier(expr)) {
    yield* returnObjects(localInit(expr, owner, checker), owner, checker, seen)
  } else if (ts.isConditionalExpression(expr)) {
    yield* returnObjects(expr.whenTrue, owner, checker, seen)
    yield* returnObjects(expr.whenFalse, owner, checker, seen)
  } else if (ts.isSatisfiesExpression(expr)) {
    if (!hasNamedType(expr.type)) yield* returnObjects(expr.expression, owner, checker, seen)
  } else if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr)
    || ts.isTypeAssertionExpression(expr) || ts.isNonNullExpression(expr)) {
    yield* returnObjects(expr.expression, owner, checker, seen)
  } else if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
      yield* returnObjects(expr.left, owner, checker, seen)
      yield* returnObjects(expr.right, owner, checker, seen)
    } else if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.CommaToken) {
      yield* returnObjects(expr.right, owner, checker, seen)
    }
  }
}

module.exports = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      nameResult: '返回对象有 {{fields}} 个成员、跨 {{lines}} 行。超过 {{maxFields}} 个成员或 {{maxLines}} 行时，请封装成命名类型或命名联合类型。',
    },
  },

  create(context) {
    const services = context.sourceCode.parserServices
    const checker = services.program.getTypeChecker()
    const reported = new WeakSet()

    function checkReturn(expr, owner) {
      if (!owner || hasNamedReturn(owner, checker)) return

      for (const object of returnObjects(expr, owner, checker, new Set())) {
        if (reported.has(object)) continue
        const node = services.tsNodeToESTreeNodeMap.get(object)
        const fields = node.properties.length
        const lines = node.loc.end.line - node.loc.start.line + 1
        if (fields <= MAX_FIELDS && lines <= MAX_LINES) continue

        reported.add(object)
        context.report({
          node,
          messageId: 'nameResult',
          data: { fields, lines, maxFields: MAX_FIELDS, maxLines: MAX_LINES },
        })
      }
    }

    return {
      ReturnStatement(node) {
        if (!node.argument) return
        const statement = services.esTreeNodeToTSNodeMap.get(node)
        checkReturn(statement.expression, ts.findAncestor(statement.parent, ts.isFunctionLike))
      },
      ArrowFunctionExpression(node) {
        if (node.body.type === 'BlockStatement') return
        const fn = services.esTreeNodeToTSNodeMap.get(node)
        checkReturn(fn.body, fn)
      },
    }
  },
}
