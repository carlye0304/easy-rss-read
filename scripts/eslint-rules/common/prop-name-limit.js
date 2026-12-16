'use strict'

/**
 * 限制普通数据对象的属性键与 TS 数据字段签名的命名长度（最多 3 个单词、15 个字符）：
 * 1. 与 careera/name-limit 互补，跳过已被 name-limit 覆盖的方法、函数属性和导出对象键；
 * 2. 禁止用本地字符串常量计算属性名（如 const KEY = 'longFieldName'; { [KEY]: v }）绕过长度检查；
 * 3. 全仓已彻底零基线，除配置显式 allow 的外部协议与第三方 SDK 键名外，一律按 error 强约束。
 */

const {
  NAME_LIMIT_MESSAGES,
  findBinding,
  isLocalMethod,
  isModuleExports,
  measureNameLimit,
  readName,
  unwrap,
} = require('./name-limit-core')

const NON_IDENT_KEY_CHARS = ['/', ':', '.', '*', ',']

function _isFnTypeProp(node) {
  return node.typeAnnotation?.typeAnnotation?.type === 'TSFunctionType'
}

function _isModuleExportsObj(objNode, source) {
  let cur = objNode
  while (cur.parent && unwrap(cur.parent) === cur) {
    cur = cur.parent
  }
  const parent = cur.parent
  if (!parent) return false
  if (parent.type === 'TSExportAssignment') return true
  return (
    parent.type === 'AssignmentExpression'
    && parent.operator === '='
    && parent.right === cur
    && isModuleExports(parent.left, source)
  )
}

function _isSkipLiteralKey(node, name) {
  if (node.key.type !== 'Literal' && node.key.type !== 'TemplateLiteral') {
    return false
  }
  return NON_IDENT_KEY_CHARS.some((ch) => name.includes(ch))
}

function _isAsciiHeaderKey(name) {
  if (!name.includes('-')) return false
  return Array.from(name).every((ch) => (
    ch === '-'
    || (ch >= 'a' && ch <= 'z')
    || (ch >= 'A' && ch <= 'Z')
    || (ch >= '0' && ch <= '9')
  ))
}

function _readStaticString(node) {
  const expr = unwrap(node)
  if (!expr) return null
  if (expr.type === 'Literal' && typeof expr.value === 'string') return expr.value
  if (expr.type === 'TemplateLiteral' && expr.expressions.length === 0) {
    return expr.quasis[0].value.cooked
  }
  return null
}

function _collectTopLevelStringConsts(programNode) {
  const map = new Map()
  for (const stmt of programNode.body) {
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
    if (!decl || decl.type !== 'VariableDeclaration' || decl.kind !== 'const') continue
    for (const item of decl.declarations) {
      if (item.id.type !== 'Identifier' || !item.init) continue
      const val = _readStaticString(item.init)
      if (val !== null) map.set(item.id.name, val)
    }
  }
  return map
}

function _resolveComputedStringKey(keyNode, source, topLevelConsts) {
  if (keyNode.type !== 'Identifier') return null
  const binding = findBinding(keyNode, source)
  if (binding) {
    if (binding.defs.length !== 1) return null
    const def = binding.defs[0]
    if (def.type !== 'Variable' || def.node.type !== 'VariableDeclarator') return null
    if (def.parent?.kind !== 'const' || !def.node.init) return null
    return _readStaticString(def.node.init)
  }
  // TS 类型节点内引用模块顶层 const 时 scope 可能不绑定值作用域，回退查顶层常量表。
  return topLevelConsts.get(keyNode.name) ?? null
}

module.exports = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          allow: {
            type: 'array',
            items: { type: 'string' },
          },
          forbidBaseline: {
            type: 'boolean',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      ...NAME_LIMIT_MESSAGES,
      computedKeyBypass:
        '禁止用常量计算属性名「[{{ident}}]」（实际键名「{{name}}」）绕过字段命名长度限制（最多 {{maxWords}} 个单词、{{maxChars}} 个字符）；请直接缩短字段名。',
    },
  },

  create(context) {
    const checked = new WeakSet()
    const source = context.sourceCode
    const allowedNames = new Set(
      Array.isArray(context.options?.[0]?.allow) ? context.options[0].allow : [],
    )
    let topLevelConsts = new Map()

    function _checkPropKey(node) {
      const key = node.key
      if (checked.has(key)) return
      if (node.computed && key.type === 'Identifier') {
        checked.add(key)
        const resolved = _resolveComputedStringKey(key, source, topLevelConsts)
        if (!resolved || _isAsciiHeaderKey(resolved) || NON_IDENT_KEY_CHARS.some((ch) => resolved.includes(ch))) {
          return
        }
        const violation = measureNameLimit(resolved)
        if (!violation) return
        context.report({
          node: key,
          messageId: 'computedKeyBypass',
          data: { ...violation.data, ident: key.name },
        })
        return
      }
      const name = readName(key, node.computed)
      if (!name) return
      checked.add(key)
      if (_isSkipLiteralKey(node, name)) return
      if (allowedNames.has(name)) return

      const violation = measureNameLimit(name)
      if (!violation) return

      context.report({
        node: key,
        messageId: violation.messageId,
        data: violation.data,
      })
    }

    return {
      Program(node) {
        topLevelConsts = _collectTopLevelStringConsts(node)
      },

      TSPropertySignature(node) {
        if (_isFnTypeProp(node)) return
        _checkPropKey(node)
      },

      Property(node) {
        if (node.parent.type !== 'ObjectExpression') return
        if (node.method || node.kind !== 'init' || isLocalMethod(node.value, source)) return
        if (_isModuleExportsObj(node.parent, source)) return
        _checkPropKey(node)
      },
    }
  },
}
