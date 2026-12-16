'use strict'

/**
 * 约束前后端优先使用标准库与统一封装工具，禁止手写脆弱轮子：
 * 禁止 Date.parse、禁止 getUTC* 手拼时区时间、禁止手写 +8 小时毫秒偏移、禁止 toISOString().slice(0, 10) 截断日期；
 * 禁止用 '0'/'9'/'a'/'z'/'A'/'Z' 字符或 ASCII 边界比较手写数字或字母校验。
 */

const path = require('node:path')

const UTC_GETTERS = new Set([
  'getUTCFullYear',
  'getUTCMonth',
  'getUTCDate',
  'getUTCHours',
  'getUTCMinutes',
  'getUTCSeconds',
])

const CHAR_BOUNDARY_LITERALS = new Set(['0', '9', 'a', 'z', 'A', 'Z'])
const ASCII_RANGE_PAIRS = [
  [48, 57],
  [65, 90],
  [97, 122],
]
const RANGE_OPERATORS = new Set(['<', '<=', '>', '>='])
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000

const DATE_UTIL_FILES = new Set([
  'apps/server/src/util/date.ts',
  'apps/web/src/util/date.ts',
  'packages/shared/src/util/date.ts',
])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _evalConstProduct(node) {
  if (!node) {
    return null
  }
  if (node.type === 'Literal' && typeof node.value === 'number') {
    return node.value
  }
  if (node.type === 'BinaryExpression' && node.operator === '*') {
    const left = _evalConstProduct(node.left)
    const right = _evalConstProduct(node.right)
    return left !== null && right !== null ? left * right : null
  }
  return null
}

function _isCharBoundaryLiteral(node) {
  return Boolean(
    node
    && node.type === 'Literal'
    && typeof node.value === 'string'
    && CHAR_BOUNDARY_LITERALS.has(node.value),
  )
}

function _readNumberLiteral(node) {
  return node && node.type === 'Literal' && typeof node.value === 'number' ? node.value : null
}

function _extractRangeNumber(binaryNode) {
  if (!binaryNode || binaryNode.type !== 'BinaryExpression' || !RANGE_OPERATORS.has(binaryNode.operator)) {
    return null
  }
  const left = _readNumberLiteral(binaryNode.left)
  const right = _readNumberLiteral(binaryNode.right)
  if (left !== null && right === null) {
    return left
  }
  if (right !== null && left === null) {
    return right
  }
  return null
}

function _isAsciiCodeRangeExpr(logicalNode) {
  if (!logicalNode || logicalNode.type !== 'LogicalExpression') {
    return false
  }
  const a = _extractRangeNumber(logicalNode.left)
  const b = _extractRangeNumber(logicalNode.right)
  if (a === null || b === null) {
    return false
  }
  return ASCII_RANGE_PAIRS.some(([low, high]) => (a === low && b === high) || (a === high && b === low))
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow hand-rolled date parsing, timezone offset math, and char-range validation',
    },
    schema: [
      {
        type: 'object',
        properties: {
          forbidRegex: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      noDateParse: '禁止手写 Date.parse 解析或校验日期，请改用统一日期工具（util/date.ts）或 zod schema。',
      noManualUtcDateParts: '禁止在日期工具之外手写 {{method}}() 拼接时区时间，请统一改用 util/date.ts。',
      noUtcIsoDateSlice: '禁止在日期工具之外用 toISOString() 截断日期字符串（跨时区会偏移一天），请统一改用日期工具函数。',
      noManualBeijingOffset: '禁止手写 +8 小时毫秒偏移（8 * 60 * 60 * 1000），请统一改用 Intl.DateTimeFormat 或 util/date.ts。',
      noCharRangeCheck: '禁止手写字符或 ASCII 编码区间比较校验数字或字母，请改用 zod 或标准校验工具。',
      noRegex: '禁止新增正则表达式，格式校验请改用 zod 或清晰字符串方法。',
    },
  },

  create(context) {
    const filename = context.filename
    if (!filename || filename === '<input>' || filename === '<text>') {
      return {}
    }
    const rel = _toPosix(path.relative(context.cwd, filename))
    if (rel.endsWith('.d.ts')) {
      return {}
    }
    const isSource = rel.startsWith('apps/server/src/')
      || rel.startsWith('apps/web/src/')
      || rel.startsWith('packages/shared/src/')
    if (!isSource) {
      return {}
    }
    const isDateUtil = DATE_UTIL_FILES.has(rel)
    const options = context.options[0] || {}
    const forbidRegex = Boolean(options.forbidRegex)

    return {
      CallExpression(node) {
        if (forbidRegex && node.callee.type === 'Identifier' && node.callee.name === 'RegExp') {
          context.report({ node, messageId: 'noRegex' })
          return
        }
        if (node.callee.type !== 'MemberExpression' || node.callee.computed) {
          return
        }
        const obj = node.callee.object
        const prop = node.callee.property
        if (prop.type !== 'Identifier') {
          return
        }
        if (!isDateUtil && obj.type === 'Identifier' && obj.name === 'Date' && prop.name === 'parse') {
          context.report({ node, messageId: 'noDateParse' })
          return
        }
        if (!isDateUtil && UTC_GETTERS.has(prop.name)) {
          context.report({
            node,
            messageId: 'noManualUtcDateParts',
            data: { method: prop.name },
          })
          return
        }
        if (
          !isDateUtil
          && (prop.name === 'slice' || prop.name === 'substring' || prop.name === 'substr')
          && obj.type === 'CallExpression'
          && obj.callee.type === 'MemberExpression'
          && !obj.callee.computed
          && obj.callee.property.type === 'Identifier'
          && obj.callee.property.name === 'toISOString'
          && _readNumberLiteral(node.arguments[0]) === 0
          && _readNumberLiteral(node.arguments[1]) === 10
        ) {
          context.report({ node, messageId: 'noUtcIsoDateSlice' })
        }
      },

      MemberExpression(node) {
        if (
          !isDateUtil
          && node.computed
          && _readNumberLiteral(node.property) === 0
          && node.object.type === 'CallExpression'
          && node.object.callee.type === 'MemberExpression'
          && !node.object.callee.computed
          && node.object.callee.property.type === 'Identifier'
          && node.object.callee.property.name === 'split'
          && node.object.arguments.length >= 1
          && node.object.arguments[0].type === 'Literal'
          && node.object.arguments[0].value === 'T'
          && node.object.callee.object.type === 'CallExpression'
          && node.object.callee.object.callee.type === 'MemberExpression'
          && !node.object.callee.object.callee.computed
          && node.object.callee.object.callee.property.type === 'Identifier'
          && node.object.callee.object.callee.property.name === 'toISOString'
        ) {
          context.report({ node, messageId: 'noUtcIsoDateSlice' })
        }
      },

      NewExpression(node) {
        if (forbidRegex && node.callee.type === 'Identifier' && node.callee.name === 'RegExp') {
          context.report({ node, messageId: 'noRegex' })
        }
      },

      Literal(node) {
        if (forbidRegex && node.regex) {
          context.report({ node, messageId: 'noRegex' })
          return
        }
        if (!isDateUtil && typeof node.value === 'number' && node.value === BEIJING_OFFSET_MS) {
          context.report({ node, messageId: 'noManualBeijingOffset' })
        }
      },

      LogicalExpression(node) {
        if (_isAsciiCodeRangeExpr(node)) {
          context.report({ node, messageId: 'noCharRangeCheck' })
        }
      },

      BinaryExpression(node) {
        if (RANGE_OPERATORS.has(node.operator)) {
          const leftIsBoundary = _isCharBoundaryLiteral(node.left)
          const rightIsBoundary = _isCharBoundaryLiteral(node.right)
          if (leftIsBoundary !== rightIsBoundary) {
            context.report({ node, messageId: 'noCharRangeCheck' })
          }
          return
        }
        if (
          !isDateUtil
          && node.operator === '*'
          && !(node.parent && node.parent.type === 'BinaryExpression' && node.parent.operator === '*')
          && _evalConstProduct(node) === BEIJING_OFFSET_MS
        ) {
          context.report({ node, messageId: 'noManualBeijingOffset' })
        }
      },
    }
  },
}
