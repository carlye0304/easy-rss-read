'use strict'

/**
 * 防止后端出现无意义的薄套娃包装层：
 * singleMethodFactory：禁止无局部状态的单方法对象工厂壳；
 * sameFileForwarder：禁止导出函数仅无加工直调同文件内另一已导出函数；
 * functionBridgeObject：禁止在 domains/** 中把同文件已导出顶层函数再打包成对象字面量导出。
 */

const path = require('node:path')

const DOMAINS_PREFIX = 'apps/server/src/domains/'

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _unwrapExpr(node) {
  let current = node
  while (
    current
    && (
      current.type === 'TSAsExpression'
      || current.type === 'TSSatisfiesExpression'
      || current.type === 'TSTypeAssertion'
      || current.type === 'TSNonNullExpression'
    )
  ) {
    current = current.expression
  }
  return current
}

function _unwrapObjectLiteral(node) {
  const expr = _unwrapExpr(node)
  if (!expr) return null
  if (expr.type === 'ObjectExpression') return expr
  if (
    expr.type === 'CallExpression'
    && !expr.optional
    && expr.arguments.length === 1
    && expr.callee.type === 'MemberExpression'
    && !expr.callee.computed
    && expr.callee.object.type === 'Identifier'
    && expr.callee.object.name === 'Object'
    && expr.callee.property.type === 'Identifier'
    && expr.callee.property.name === 'freeze'
  ) {
    const inner = _unwrapExpr(expr.arguments[0])
    return inner && inner.type === 'ObjectExpression' ? inner : null
  }
  return null
}

function _singleReturnExpr(fnNode) {
  if (!fnNode || !fnNode.body) return null
  if (fnNode.body.type !== 'BlockStatement') {
    return _unwrapExpr(fnNode.body)
  }
  if (fnNode.body.body.length !== 1) return null
  const stmt = fnNode.body.body[0]
  if (stmt.type !== 'ReturnStatement' || !stmt.argument) return null
  return _unwrapExpr(stmt.argument)
}

function _isFunctionExpr(node) {
  return Boolean(
    node
    && (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'),
  )
}

function _collectParamNames(fnNode) {
  const names = new Set()
  for (const param of fnNode.params || []) {
    const target = param.type === 'AssignmentPattern' ? param.left : param
    if (target.type === 'Identifier') {
      names.add(target.name)
    } else if (target.type === 'ObjectPattern') {
      for (const prop of target.properties) {
        if (prop.type === 'Property' && prop.value.type === 'Identifier') {
          names.add(prop.value.name)
        } else if (prop.type === 'RestElement' && prop.argument.type === 'Identifier') {
          names.add(prop.argument.name)
        }
      }
    }
  }
  return names
}

function _isPassthroughArg(node, paramNames) {
  const expr = _unwrapExpr(node)
  if (!expr) return false
  if (expr.type === 'Literal') return true
  if (expr.type === 'Identifier') return paramNames.has(expr.name)
  if (expr.type === 'MemberExpression' && !expr.computed) {
    return _isPassthroughArg(expr.object, paramNames)
  }
  if (expr.type === 'ObjectExpression') {
    return expr.properties.every((prop) => {
      if (prop.type === 'SpreadElement') return _isPassthroughArg(prop.argument, paramNames)
      return prop.type === 'Property' && _isPassthroughArg(prop.value, paramNames)
    })
  }
  return false
}

function _isPureCallExpr(expr) {
  if (!expr) return null
  const target = expr.type === 'AwaitExpression' ? _unwrapExpr(expr.argument) : expr
  if (!target || target.type !== 'CallExpression') return null
  return target
}

function _checkSingleMethodFactory(context, fnNode, reportNode, name) {
  const ret = _singleReturnExpr(fnNode)
  const obj = _unwrapObjectLiteral(ret)
  if (!obj || obj.properties.length !== 1) return false
  const prop = obj.properties[0]
  if (prop.type !== 'Property' || prop.computed) return false
  const methodVal = _unwrapExpr(prop.value)
  if (!_isFunctionExpr(methodVal)) return false
  const innerRet = _singleReturnExpr(methodVal)
  if (!_isPureCallExpr(innerRet)) return false
  const methodName = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value ?? '')
  context.report({
    node: reportNode,
    messageId: 'singleMethodFactory',
    data: { name, method: methodName },
  })
  return true
}

function _collectDeclaredFunctions(body) {
  const declared = new Map()
  for (const stmt of body) {
    if (stmt.type === 'FunctionDeclaration' && stmt.id) {
      declared.set(stmt.id.name, { name: stmt.id.name, idNode: stmt.id, fnNode: stmt })
      continue
    }
    if (stmt.type === 'VariableDeclaration') {
      for (const item of stmt.declarations) {
        if (item.id.type !== 'Identifier' || !item.init) continue
        const init = _unwrapExpr(item.init)
        if (_isFunctionExpr(init)) {
          declared.set(item.id.name, { name: item.id.name, idNode: item.id, fnNode: init })
        }
      }
    }
  }
  return declared
}

function _collectExportedFunctions(body) {
  const declared = _collectDeclaredFunctions(body)
  const exported = new Map()
  for (const stmt of body) {
    if (stmt.type === 'ExportNamedDeclaration') {
      if (stmt.declaration) {
        const decl = stmt.declaration
        if (decl.type === 'FunctionDeclaration' && decl.id) {
          exported.set(decl.id.name, { name: decl.id.name, idNode: decl.id, fnNode: decl })
        } else if (decl.type === 'VariableDeclaration') {
          for (const item of decl.declarations) {
            if (item.id.type !== 'Identifier' || !item.init) continue
            const init = _unwrapExpr(item.init)
            if (_isFunctionExpr(init)) {
              exported.set(item.id.name, { name: item.id.name, idNode: item.id, fnNode: init })
            }
          }
        }
      } else {
        for (const spec of stmt.specifiers || []) {
          if (spec.type === 'ExportSpecifier' && spec.local.type === 'Identifier') {
            const entry = declared.get(spec.local.name)
            if (entry) exported.set(entry.name, entry)
          }
        }
      }
      continue
    }
    if (stmt.type === 'ExportDefaultDeclaration') {
      const decl = stmt.declaration
      if (decl && decl.type === 'FunctionDeclaration' && decl.id) {
        exported.set(decl.id.name, { name: decl.id.name, idNode: decl.id, fnNode: decl })
      } else if (decl && decl.type === 'Identifier') {
        const entry = declared.get(decl.name)
        if (entry) exported.set(entry.name, entry)
      }
    }
  }
  return exported
}

function _isFunctionBridgeObj(objExpr, exportedFns) {
  if (!objExpr || objExpr.properties.length === 0) return false
  return objExpr.properties.every((prop) => {
    if (prop.type !== 'Property' || prop.computed) return false
    const val = _unwrapExpr(prop.value)
    return Boolean(val && val.type === 'Identifier' && exportedFns.has(val.name))
  })
}

function _collectExportedObjects(body) {
  const declaredObjs = new Map()
  const exportedObjs = []
  for (const stmt of body) {
    if (stmt.type === 'VariableDeclaration') {
      for (const item of stmt.declarations) {
        if (item.id.type !== 'Identifier' || !item.init) continue
        const obj = _unwrapObjectLiteral(item.init)
        if (obj) {
          declaredObjs.set(item.id.name, { name: item.id.name, idNode: item.id, objExpr: obj })
        }
      }
      continue
    }
    if (stmt.type === 'ExportNamedDeclaration') {
      if (stmt.declaration && stmt.declaration.type === 'VariableDeclaration') {
        for (const item of stmt.declaration.declarations) {
          if (item.id.type !== 'Identifier' || !item.init) continue
          const obj = _unwrapObjectLiteral(item.init)
          if (obj) {
            exportedObjs.push({ name: item.id.name, idNode: item.id, objExpr: obj })
          }
        }
      } else {
        for (const spec of stmt.specifiers || []) {
          if (spec.type === 'ExportSpecifier' && spec.local.type === 'Identifier') {
            const entry = declaredObjs.get(spec.local.name)
            if (entry) exportedObjs.push(entry)
          }
        }
      }
    }
  }
  return exportedObjs
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow single-method closure factory wrappers, same-file passthrough forwarders, and exported function-bridge objects',
    },
    schema: [],
    messages: {
      singleMethodFactory:
        '禁止为单次函数调用套一层无状态的单方法对象工厂「{{name}} -> {{method}}()」，请直接调用目标函数。',
      sameFileForwarder:
        '导出函数「{{name}}」只是同文件已导出函数「{{target}}」的无加工薄转发，请合并或直接调用「{{target}}」。',
      functionBridgeObject:
        '禁止在业务域中再导出同文件顶层函数的对象桥接壳「{{name}}」，请由调用方直接 import 顶层函数。',
    },
  },

  create(context) {
    const filename = context.filename
    const isRealFile = Boolean(filename && filename !== '<input>' && filename !== '<text>')
    const rel = isRealFile ? _toPosix(path.relative(context.cwd, filename)) : ''
    const inDomains = rel.startsWith(DOMAINS_PREFIX)

    return {
      Program(programNode) {
        const exported = _collectExportedFunctions(programNode.body)

        for (const entry of exported.values()) {
          if (_checkSingleMethodFactory(context, entry.fnNode, entry.idNode, entry.name)) {
            continue
          }

          const ret = _singleReturnExpr(entry.fnNode)
          const call = _isPureCallExpr(ret)
          if (!call || call.callee.type !== 'Identifier') continue
          const targetName = call.callee.name
          if (targetName === entry.name || !exported.has(targetName)) continue

          const paramNames = _collectParamNames(entry.fnNode)
          const allPassthrough = call.arguments.every((arg) => _isPassthroughArg(arg, paramNames))
          if (!allPassthrough) continue

          context.report({
            node: entry.idNode,
            messageId: 'sameFileForwarder',
            data: { name: entry.name, target: targetName },
          })
        }

        if (inDomains) {
          for (const objEntry of _collectExportedObjects(programNode.body)) {
            if (_isFunctionBridgeObj(objEntry.objExpr, exported)) {
              context.report({
                node: objEntry.idNode,
                messageId: 'functionBridgeObject',
                data: { name: objEntry.name },
              })
            }
          }
        }
      },
    }
  },
}
