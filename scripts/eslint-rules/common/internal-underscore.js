'use strict'

/**
 * 校验模块与类的函数命名可见性：
 * 未通过 export 导出的模块顶层函数、工厂体内未返回给外部的内部辅助函数，以及 private 方法必须以 "_" 开头；
 * 对外导出、由工厂返回、或 public 方法名禁止以 "_" 开头；
 * 在 .tsx 文件中，允许文件内未导出的局部 React 组件（PascalCase 且含 JSX）与局部 React Hook（useXxx）保持无 "_" 前缀以遵循 React Hook 规范。
 */

const _isFunctionNode = (node) => Boolean(
  node && (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'),
)

const _isAsciiUpper = (ch) => Boolean(ch && ch >= 'A' && ch <= 'Z')

const _containsJsx = (root, visitorKeys) => {
  if (!root || typeof root !== 'object') return false
  if (root.type === 'JSXElement' || root.type === 'JSXFragment') return true
  const keys = visitorKeys[root.type] || []
  for (const key of keys) {
    const child = root[key]
    if (Array.isArray(child)) {
      for (const item of child) {
        if (_containsJsx(item, visitorKeys)) return true
      }
    } else if (child && typeof child.type === 'string') {
      if (_containsJsx(child, visitorKeys)) return true
    }
  }
  return false
}

const _isLocalReactUnit = (isTsx, name, fnNode, visitorKeys) => {
  if (!isTsx || !name) return false
  if (name.startsWith('use') && _isAsciiUpper(name[3])) return true
  if (_isAsciiUpper(name[0]) && _containsJsx(fnNode.body, visitorKeys)) return true
  return false
}

const _unwrapExpression = (node) => {
  let current = node
  while (current) {
    if (
      current.type === 'TSAsExpression'
      || current.type === 'TSSatisfiesExpression'
      || current.type === 'TSTypeAssertion'
      || current.type === 'TSNonNullExpression'
    ) {
      current = current.expression
      continue
    }
    if (
      current.type === 'CallExpression'
      && !current.optional
      && current.arguments.length === 1
      && current.callee.type === 'MemberExpression'
      && !current.callee.computed
      && current.callee.object.type === 'Identifier'
      && current.callee.object.name === 'Object'
      && current.callee.property.type === 'Identifier'
      && current.callee.property.name === 'freeze'
    ) {
      current = current.arguments[0]
      continue
    }
    break
  }
  return current
}

const _getPropertyKeyName = (keyNode, computed) => {
  if (!keyNode) return null
  if (computed) {
    return keyNode.type === 'Literal' && typeof keyNode.value === 'string' ? keyNode.value : null
  }
  if (keyNode.type === 'Identifier') return keyNode.name
  if (keyNode.type === 'Literal' && typeof keyNode.value === 'string') return keyNode.value
  return null
}

const _collectDeclarationNode = (declStmt, functions, objectLiterals) => {
  if (!declStmt) return
  if (declStmt.type === 'FunctionDeclaration' && declStmt.id) {
    functions.set(declStmt.id.name, { name: declStmt.id.name, idNode: declStmt.id, fnNode: declStmt })
    return
  }
  if (declStmt.type !== 'VariableDeclaration') return
  for (const decl of declStmt.declarations) {
    if (decl.id.type !== 'Identifier' || !decl.init) continue
    const init = _unwrapExpression(decl.init)
    if (_isFunctionNode(init)) {
      functions.set(decl.id.name, { name: decl.id.name, idNode: decl.id, fnNode: init })
    } else if (init && init.type === 'ObjectExpression') {
      objectLiterals.set(decl.id.name, init)
    }
  }
}

const _collectBodyDeclarations = (statements) => {
  const functions = new Map()
  const objectLiterals = new Map()

  for (const stmt of statements) {
    if (stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration') {
      _collectDeclarationNode(stmt.declaration, functions, objectLiterals)
      continue
    }
    _collectDeclarationNode(stmt, functions, objectLiterals)
  }

  return { functions, objectLiterals }
}

const _collectExposedFromObject = (
  objectExpr,
  localObjects,
  localFunctions,
  exposedLocalNames,
  exposedKeys,
  visited = new Set(),
) => {
  for (const prop of objectExpr.properties) {
    if (prop.type === 'SpreadElement') {
      const arg = _unwrapExpression(prop.argument)
      if (arg && arg.type === 'Identifier' && localObjects.has(arg.name) && !visited.has(arg.name)) {
        visited.add(arg.name)
        _collectExposedFromObject(
          localObjects.get(arg.name),
          localObjects,
          localFunctions,
          exposedLocalNames,
          exposedKeys,
          visited,
        )
      }
      continue
    }
    if (prop.type !== 'Property') continue

    const keyName = _getPropertyKeyName(prop.key, prop.computed)
    const propValue = _unwrapExpression(prop.value)
    const isMethodOrFn = prop.method || _isFunctionNode(propValue)
    const refsLocalFn = propValue && propValue.type === 'Identifier' && localFunctions.has(propValue.name)

    if (refsLocalFn) {
      exposedLocalNames.add(propValue.name)
    }
    if (keyName && (isMethodOrFn || refsLocalFn)) {
      exposedKeys.push({ name: keyName, node: prop.key })
    }
  }
}

const _isModuleExports = (node) => (
  node
  && node.type === 'MemberExpression'
  && !node.computed
  && node.object.type === 'Identifier'
  && node.object.name === 'module'
  && node.property.type === 'Identifier'
  && node.property.name === 'exports'
)

const _isExportsObject = (node) => (
  (node && node.type === 'Identifier' && node.name === 'exports')
  || _isModuleExports(node)
)

const _collectExportedValue = (valueNode, localObjects, localFunctions, exportedLocalNames, exportedKeys) => {
  const unwrapped = _unwrapExpression(valueNode)
  if (!unwrapped) return
  if (unwrapped.type === 'ObjectExpression') {
    _collectExposedFromObject(unwrapped, localObjects, localFunctions, exportedLocalNames, exportedKeys)
  } else if (unwrapped.type === 'Identifier') {
    if (localFunctions.has(unwrapped.name)) {
      exportedLocalNames.add(unwrapped.name)
    } else if (localObjects.has(unwrapped.name)) {
      _collectExposedFromObject(
        localObjects.get(unwrapped.name),
        localObjects,
        localFunctions,
        exportedLocalNames,
        exportedKeys,
        new Set([unwrapped.name]),
      )
    }
  }
}

const _collectModuleExports = (statements, localObjects, localFunctions) => {
  const exportedLocalNames = new Set()
  const exportedKeys = []

  for (const stmt of statements) {
    if (stmt.type === 'ExportNamedDeclaration') {
      if (stmt.exportKind === 'type') continue
      if (stmt.declaration) {
        if (stmt.declaration.type === 'FunctionDeclaration' && stmt.declaration.id) {
          exportedLocalNames.add(stmt.declaration.id.name)
        } else if (stmt.declaration.type === 'VariableDeclaration') {
          for (const decl of stmt.declaration.declarations) {
            if (decl.id.type !== 'Identifier') continue
            if (localFunctions.has(decl.id.name)) {
              exportedLocalNames.add(decl.id.name)
            } else if (localObjects.has(decl.id.name)) {
              _collectExposedFromObject(
                localObjects.get(decl.id.name),
                localObjects,
                localFunctions,
                exportedLocalNames,
                exportedKeys,
                new Set([decl.id.name]),
              )
            }
          }
        }
      }
      if (!stmt.source && Array.isArray(stmt.specifiers)) {
        for (const spec of stmt.specifiers) {
          if (spec.type !== 'ExportSpecifier' || spec.exportKind === 'type') continue
          const localName = spec.local?.name
          const exportedName = _getPropertyKeyName(spec.exported, false)
          if (localName && localFunctions.has(localName)) {
            exportedLocalNames.add(localName)
            if (exportedName && exportedName !== localName) {
              exportedKeys.push({ name: exportedName, node: spec.exported })
            }
          } else if (localName && localObjects.has(localName)) {
            _collectExposedFromObject(
              localObjects.get(localName),
              localObjects,
              localFunctions,
              exportedLocalNames,
              exportedKeys,
              new Set([localName]),
            )
          }
        }
      }
      continue
    }

    if (stmt.type === 'ExportDefaultDeclaration') {
      if (stmt.declaration?.type === 'FunctionDeclaration' && stmt.declaration.id) {
        exportedLocalNames.add(stmt.declaration.id.name)
      } else {
        _collectExportedValue(stmt.declaration, localObjects, localFunctions, exportedLocalNames, exportedKeys)
      }
      continue
    }

    if (stmt.type === 'TSExportAssignment') {
      _collectExportedValue(stmt.expression, localObjects, localFunctions, exportedLocalNames, exportedKeys)
      continue
    }

    if (stmt.type !== 'ExpressionStatement' || stmt.expression.type !== 'AssignmentExpression') continue
    const { left, right } = stmt.expression

    if (_isModuleExports(left)) {
      _collectExportedValue(right, localObjects, localFunctions, exportedLocalNames, exportedKeys)
      continue
    }

    if (left.type === 'MemberExpression' && !left.computed && _isExportsObject(left.object)) {
      const keyName = _getPropertyKeyName(left.property, left.computed)
      const rightValue = _unwrapExpression(right)
      const refsLocalFn = rightValue && rightValue.type === 'Identifier' && localFunctions.has(rightValue.name)
      if (refsLocalFn) exportedLocalNames.add(rightValue.name)
      if (keyName && (_isFunctionNode(rightValue) || refsLocalFn)) {
        exportedKeys.push({ name: keyName, node: left.property })
      }
    }
  }

  return { exportedLocalNames, exportedKeys }
}

const _findFactoryReturnObject = (fnNode, bodyFunctions, bodyObjects) => {
  if (!fnNode || fnNode.async || fnNode.body?.type !== 'BlockStatement') return null
  for (const stmt of fnNode.body.body) {
    if (stmt.type !== 'ReturnStatement' || !stmt.argument) continue
    const arg = _unwrapExpression(stmt.argument)
    let obj = null
    const visited = new Set()
    if (arg && arg.type === 'ObjectExpression') obj = arg
    else if (arg && arg.type === 'Identifier' && bodyObjects.has(arg.name)) {
      obj = bodyObjects.get(arg.name)
      visited.add(arg.name)
    }
    if (!obj) continue

    const exposedNames = new Set()
    const exposedKeys = []
    _collectExposedFromObject(obj, bodyObjects, bodyFunctions, exposedNames, exposedKeys, visited)
    if (exposedNames.size > 0 || exposedKeys.length > 0) {
      return { obj, exposedNames, exposedKeys }
    }
  }
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require leading underscore for internal functions and disallow leading underscore on exports',
    },
    schema: [],
    messages: {
      internalMustStartWithUnderscore: '内部方法 "{{name}}" 必须以 "_" 开头（建议改为 "_{{name}}"）。',
      exportedMustNotStartWithUnderscore: '对外导出的方法 "{{name}}" 不能以 "_" 开头。',
    },
  },

  create(context) {
    const isTsx = Boolean(context.filename && context.filename.endsWith('.tsx'))
    const visitorKeys = context.sourceCode.visitorKeys

    return {
      Program(programNode) {
        const { functions, objectLiterals } = _collectBodyDeclarations(programNode.body)
        const { exportedLocalNames, exportedKeys } = _collectModuleExports(
          programNode.body,
          objectLiterals,
          functions,
        )

        for (const entry of functions.values()) {
          const isExported = exportedLocalNames.has(entry.name)
          const hasUnderscore = entry.name.startsWith('_')
          if (!isExported && !hasUnderscore && !_isLocalReactUnit(isTsx, entry.name, entry.fnNode, visitorKeys)) {
            context.report({
              node: entry.idNode,
              messageId: 'internalMustStartWithUnderscore',
              data: { name: entry.name },
            })
          } else if (isExported && hasUnderscore) {
            context.report({
              node: entry.idNode,
              messageId: 'exportedMustNotStartWithUnderscore',
              data: { name: entry.name },
            })
          }

          if (!isExported) continue
          const bodyStmts = entry.fnNode.body?.type === 'BlockStatement' ? entry.fnNode.body.body : null
          if (!bodyStmts) continue

          const inner = _collectBodyDeclarations(bodyStmts)
          const factoryReturn = _findFactoryReturnObject(entry.fnNode, inner.functions, inner.objectLiterals)
          if (!factoryReturn) continue

          const { exposedNames: returnedLocalNames, exposedKeys: returnedKeys } = factoryReturn

          for (const innerEntry of inner.functions.values()) {
            const isReturned = returnedLocalNames.has(innerEntry.name)
            const innerUnderscore = innerEntry.name.startsWith('_')
            if (!isReturned && !innerUnderscore) {
              context.report({
                node: innerEntry.idNode,
                messageId: 'internalMustStartWithUnderscore',
                data: { name: innerEntry.name },
              })
            } else if (isReturned && innerUnderscore) {
              context.report({
                node: innerEntry.idNode,
                messageId: 'exportedMustNotStartWithUnderscore',
                data: { name: innerEntry.name },
              })
            }
          }

          for (const key of returnedKeys) {
            if (key.name.startsWith('_')) {
              context.report({
                node: key.node,
                messageId: 'exportedMustNotStartWithUnderscore',
                data: { name: key.name },
              })
            }
          }
        }

        for (const key of exportedKeys) {
          if (key.name.startsWith('_')) {
            context.report({
              node: key.node,
              messageId: 'exportedMustNotStartWithUnderscore',
              data: { name: key.name },
            })
          }
        }
      },

      MethodDefinition(node) {
        if (node.kind === 'constructor' || node.computed) return
        if (node.key.type === 'PrivateIdentifier') return
        const name = _getPropertyKeyName(node.key, false)
        if (!name) return
        if (node.accessibility === 'private' && !name.startsWith('_')) {
          context.report({
            node: node.key,
            messageId: 'internalMustStartWithUnderscore',
            data: { name },
          })
        } else if (node.accessibility === 'public' && name.startsWith('_')) {
          context.report({
            node: node.key,
            messageId: 'exportedMustNotStartWithUnderscore',
            data: { name },
          })
        }
      },

      PropertyDefinition(node) {
        if (node.computed || node.key.type === 'PrivateIdentifier') return
        if (!_isFunctionNode(_unwrapExpression(node.value))) return
        const name = _getPropertyKeyName(node.key, false)
        if (!name) return
        if (node.accessibility === 'private' && !name.startsWith('_')) {
          context.report({
            node: node.key,
            messageId: 'internalMustStartWithUnderscore',
            data: { name },
          })
        } else if (node.accessibility === 'public' && name.startsWith('_')) {
          context.report({
            node: node.key,
            messageId: 'exportedMustNotStartWithUnderscore',
            data: { name },
          })
        }
      },
    }
  },
}
