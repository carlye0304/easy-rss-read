'use strict'

/**
 * 禁止后端业务域核心层（domains/<domain>/{domain,application}/）与跨领域编排层（flows/）混入数据库列名或外部协议 snake_case 线形：
 * 禁止声明或读写 snake_case 属性键（仅放行全大写枚举键 SCREAMING_SNAKE_CASE 与前导 _xxx）；
 * 禁止导出 HTTP 响应/线协议命名的符号（Compatible*、*Response、*Resp、*WireView、*HttpView、*Wire）。
 * SQLite snake_case 行映射统一留在 infrastructure/，HTTP 响应适配统一留在 routes/。
 */

const {
  findBinding,
  isModuleExports,
  unwrap,
} = require('../common/name-limit-core')

const WIRE_EXPORT_SUFFIXES = [
  'Response',
  'Resp',
  'WireView',
  'HttpView',
  'Wire',
]

const COMPAT_PREFIX = 'Compatible'

function _isLower(ch) {
  return ch >= 'a' && ch <= 'z'
}

function _isUpper(ch) {
  return ch >= 'A' && ch <= 'Z'
}

function _isDigit(ch) {
  return ch >= '0' && ch <= '9'
}

function _isAlnum(ch) {
  return _isLower(ch) || _isUpper(ch) || _isDigit(ch)
}

function _isIdentChar(ch) {
  return _isAlnum(ch) || ch === '_'
}

function _isSnakeWireKey(name) {
  if (!name || !name.includes('_')) {
    return false
  }
  let hasLower = false
  let hasInternalUnderscore = false
  for (let i = 0; i < name.length; i += 1) {
    const ch = name[i]
    if (!_isIdentChar(ch)) {
      return false
    }
    if (_isLower(ch)) {
      hasLower = true
    }
    if (ch === '_' && i > 0 && i < name.length - 1 && _isAlnum(name[i - 1]) && _isAlnum(name[i + 1])) {
      hasInternalUnderscore = true
    }
  }
  return hasLower && hasInternalUnderscore
}

function _isWireExportName(name) {
  if (!name) {
    return false
  }
  if (
    name.startsWith(COMPAT_PREFIX)
    && name.length > COMPAT_PREFIX.length
    && _isUpper(name[COMPAT_PREFIX.length])
  ) {
    return true
  }
  for (const suffix of WIRE_EXPORT_SUFFIXES) {
    if (
      name.endsWith(suffix)
      && name.length > suffix.length
      && _isAlnum(name[name.length - suffix.length - 1])
    ) {
      return true
    }
  }
  return false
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

function _resolvePropName(node, source, topLevelConsts) {
  const key = node.key
  if (!key) return null
  if (!node.computed) {
    if (key.type === 'Identifier') return key.name
    if (key.type === 'Literal' && typeof key.value === 'string') return key.value
    return null
  }
  const literal = _readStaticString(key)
  if (literal !== null) return literal
  if (key.type !== 'Identifier') return null
  const binding = findBinding(key, source)
  if (binding) {
    if (binding.defs.length !== 1) return null
    const def = binding.defs[0]
    if (def.type !== 'Variable' || def.node.type !== 'VariableDeclarator') return null
    if (def.parent?.kind !== 'const' || !def.node.init) return null
    return _readStaticString(def.node.init)
  }
  return topLevelConsts.get(key.name) ?? null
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

function _exportedNameOf(node) {
  if (!node) return null
  if (node.type === 'Identifier') return node.name
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow snake_case wire/DB keys and Response/Wire export names inside domain, application, and flows layers',
    },
    schema: [],
    messages: {
      snakeCaseWireKey:
        '领域/应用/流程层禁止定义或消费 snake_case 外部协议或表列字段「{{name}}」；请统一使用 camelCase，将 SQLite/外部协议映射留在 infrastructure/ 或 gateway/。',
      wireExportName:
        '领域/应用/流程层禁止导出 HTTP/线协议命名符号「{{name}}」；请让领域层只表达业务概念，HTTP 响应适配留在 routes/。',
    },
  },

  create(context) {
    const source = context.sourceCode
    let topLevelConsts = new Map()

    function _checkPropNode(node) {
      const name = _resolvePropName(node, source, topLevelConsts)
      if (name && _isSnakeWireKey(name)) {
        context.report({
          node: node.key,
          messageId: 'snakeCaseWireKey',
          data: { name },
        })
      }
    }

    function _checkExportId(idNode) {
      const name = _exportedNameOf(idNode)
      if (name && _isWireExportName(name)) {
        context.report({
          node: idNode,
          messageId: 'wireExportName',
          data: { name },
        })
      }
    }

    return {
      Program(node) {
        topLevelConsts = _collectTopLevelStringConsts(node)
      },

      TSPropertySignature(node) {
        _checkPropNode(node)
      },

      Property(node) {
        if (node.method || node.kind !== 'init') return
        if (node.parent.type === 'ObjectExpression' && _isModuleExportsObj(node.parent, source)) return
        if (node.parent.type !== 'ObjectExpression' && node.parent.type !== 'ObjectPattern') return
        _checkPropNode(node)
      },

      ExportNamedDeclaration(node) {
        if (node.declaration) {
          const decl = node.declaration
          if (decl.type === 'VariableDeclaration') {
            for (const item of decl.declarations) {
              _checkExportId(item.id)
            }
          } else if (decl.id) {
            _checkExportId(decl.id)
          }
        }
        for (const spec of node.specifiers || []) {
          _checkExportId(spec.exported)
        }
      },

      ExportDefaultDeclaration(node) {
        if (node.declaration && node.declaration.id) {
          _checkExportId(node.declaration.id)
        }
      },
    }
  },
}
