'use strict'

/**
 * 禁止在函数业务逻辑中直接耦合魔法数字或魔法字符串，必要时必须抽成模块级常量或冻结枚举。
 *
 * 自动豁免：
 * 模块顶层定义（const 常量、Object.freeze 枚举、Zod schema、配置表等）；
 * 日志调用（console.*、log.*、logger.*、logField、stdout/stderr）；
 * 人类可读的错误诊断文案（new Error(...) 首参，以及 err/fail/new *Error 的第二参）；
 * 通用索引与空值哨兵（-1、0、1、''）；
 * JSX 标签直接属性字面量（如 className="..."、type="button"、size={18}，不含 JSX 逻辑表达式内的业务比较）；
 * import/export/require 路径、'use strict' 指令、对象/类属性键、TS 类型字面量、typeof 比较。
 */

const ALLOWED_NUMBERS = new Set([-1, 0, 1])
const SORT_DIRECTIONS = new Set(['asc', 'desc'])
const LOG_OBJECT_NAMES = new Set(['console', 'log', 'logger'])
const LOG_FN_NAMES = new Set(['logField'])
const ERROR_HELPER_NAMES = new Set(['err', 'fail'])
const STD_ERROR_CTORS = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'URIError',
  'EvalError',
])
const TS_TYPE_NODE_TYPES = new Set([
  'TSLiteralType',
  'TSImportType',
  'TSModuleDeclaration',
  'TSExternalModuleReference',
  'TSPropertySignature',
  'TSMethodSignature',
])
const BINARY_EQ_OPS = new Set(['===', '!==', '==', '!='])
const SELECTOR_METHODS = new Set(['querySelector', 'querySelectorAll', 'closest', 'select', 'selectAll'])

function _isDomSelectorCall(callNode, argNode) {
  if (callNode.arguments.indexOf(argNode) !== 0 || argNode.type !== 'Literal' || typeof argNode.value !== 'string') {
    return false
  }
  const callee = callNode.callee
  if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') {
    return false
  }
  if (SELECTOR_METHODS.has(callee.property.name)) {
    return argNode.value.startsWith('.') || argNode.value.startsWith('#') || argNode.value.startsWith('[')
  }
  return false
}

function _isDirectJsxAttributeLiteral(node) {
  const parent = node.parent
  if (!parent) return false
  if (parent.type === 'JSXAttribute' && parent.value === node) {
    return true
  }
  if (
    parent.type === 'JSXExpressionContainer'
    && parent.expression === node
    && parent.parent
    && parent.parent.type === 'JSXAttribute'
  ) {
    return true
  }
  return false
}

function _isFnNode(node) {
  return (
    node.type === 'FunctionDeclaration'
    || node.type === 'FunctionExpression'
    || node.type === 'ArrowFunctionExpression'
  )
}

function _isLogCallee(callee) {
  if (!callee) {
    return false
  }
  if (callee.type === 'Identifier') {
    return LOG_FN_NAMES.has(callee.name)
  }
  if (callee.type !== 'MemberExpression' || callee.computed) {
    return false
  }
  const obj = callee.object
  if (obj.type === 'Identifier' && LOG_OBJECT_NAMES.has(obj.name)) {
    return true
  }
  if (
    obj.type === 'MemberExpression'
    && !obj.computed
    && obj.property.type === 'Identifier'
  ) {
    if (LOG_OBJECT_NAMES.has(obj.property.name)) {
      return true
    }
    if (
      obj.object.type === 'Identifier'
      && obj.object.name === 'process'
      && (obj.property.name === 'stdout' || obj.property.name === 'stderr')
      && callee.property.type === 'Identifier'
      && callee.property.name === 'write'
    ) {
      return true
    }
  }
  return false
}

function _isFrozenCall(node) {
  return Boolean(
    node
    && node.type === 'CallExpression'
    && !node.optional
    && node.callee.type === 'MemberExpression'
    && !node.callee.computed
    && node.callee.object.type === 'Identifier'
    && node.callee.object.name === 'Object'
    && node.callee.property.type === 'Identifier'
    && node.callee.property.name === 'freeze',
  )
}

function _isErrorMessageArg(callOrNewNode, argNode) {
  if (callOrNewNode.type === 'NewExpression') {
    const callee = callOrNewNode.callee
    const ctorName = callee.type === 'Identifier'
      ? callee.name
      : (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier'
        ? callee.property.name
        : '')
    if (!ctorName.endsWith('Error')) {
      return false
    }
    const argIndex = callOrNewNode.arguments.indexOf(argNode)
    if (STD_ERROR_CTORS.has(ctorName)) {
      return argIndex === 0
    }
    return argIndex === 1
  }
  if (callOrNewNode.type === 'CallExpression' && callOrNewNode.callee.type === 'Identifier') {
    if (ERROR_HELPER_NAMES.has(callOrNewNode.callee.name)) {
      return callOrNewNode.arguments.indexOf(argNode) === 1
    }
  }
  return false
}

function _isTypeofComparison(node) {
  const parent = node.parent
  if (!parent || parent.type !== 'BinaryExpression' || !BINARY_EQ_OPS.has(parent.operator)) {
    return false
  }
  const other = parent.left === node ? parent.right : parent.left
  return other.type === 'UnaryExpression' && other.operator === 'typeof'
}

function _isNonComputedKey(node) {
  const parent = node.parent
  if (!parent) {
    return false
  }
  if (
    (parent.type === 'Property'
      || parent.type === 'MethodDefinition'
      || parent.type === 'PropertyDefinition')
    && parent.key === node
    && !parent.computed
  ) {
    return true
  }
  if (parent.type === 'TSEnumMember' && parent.id === node) {
    return true
  }
  return false
}

function _isImportOrRequirePath(node) {
  const parent = node.parent
  if (!parent) {
    return false
  }
  if (
    (parent.type === 'ImportDeclaration'
      || parent.type === 'ExportNamedDeclaration'
      || parent.type === 'ExportAllDeclaration'
      || parent.type === 'ImportExpression')
    && parent.source === node
  ) {
    return true
  }
  if (
    parent.type === 'CallExpression'
    && parent.callee.type === 'Identifier'
    && parent.callee.name === 'require'
    && parent.arguments[0] === node
  ) {
    return true
  }
  return false
}

function _isDirective(node) {
  const parent = node.parent
  return Boolean(parent && parent.type === 'ExpressionStatement' && parent.directive === node.value)
}

function _isSortDirection(node) {
  if (typeof node.value !== 'string' || !SORT_DIRECTIONS.has(node.value)) {
    return false
  }
  let curr = node.parent
  while (curr && !_isFnNode(curr)) {
    if (
      curr.type === 'Property'
      && !curr.computed
      && curr.key.type === 'Identifier'
      && curr.key.name === 'orderBy'
    ) {
      return true
    }
    curr = curr.parent
  }
  return false
}

function _isInExemptAncestor(node) {
  let child = node
  let parent = node.parent
  while (parent) {
    if (TS_TYPE_NODE_TYPES.has(parent.type)) {
      return true
    }
    if (parent.type === 'CallExpression') {
      if (_isLogCallee(parent.callee) || _isFrozenCall(parent)) {
        return true
      }
      if (_isErrorMessageArg(parent, child) || _isDomSelectorCall(parent, child)) {
        return true
      }
    }
    if (parent.type === 'NewExpression' && _isErrorMessageArg(parent, child)) {
      return true
    }
    child = parent
    parent = parent.parent
  }
  return false
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow coupled magic numbers and strings inside functions; require named constants or frozen enums',
    },
    schema: [],
    messages: {
      magicNumber:
        '禁止在函数逻辑中直接写魔法数字「{{raw}}」；请抽成语义明确的模块级常量或冻结枚举。',
      magicString:
        '禁止在函数逻辑中直接写魔法字符串「{{raw}}」；请抽成语义明确的模块级常量或冻结枚举（日志、异常说明文案与 JSX 标签直接属性除外）。',
    },
  },

  create(context) {
    let fnDepth = 0

    function _enterFn() {
      fnDepth += 1
    }

    function _exitFn() {
      fnDepth -= 1
    }

    return {
      FunctionDeclaration: _enterFn,
      'FunctionDeclaration:exit': _exitFn,
      FunctionExpression: _enterFn,
      'FunctionExpression:exit': _exitFn,
      ArrowFunctionExpression: _enterFn,
      'ArrowFunctionExpression:exit': _exitFn,

      Literal(node) {
        if (fnDepth === 0) {
          return
        }
        if (node.regex) {
          return
        }
        if (_isDirectJsxAttributeLiteral(node)) {
          return
        }
        if (typeof node.value === 'number') {
          const isNegated = Boolean(
            node.parent
            && node.parent.type === 'UnaryExpression'
            && node.parent.operator === '-'
            && node.parent.argument === node,
          )
          const effectiveValue = isNegated ? -node.value : node.value
          if (ALLOWED_NUMBERS.has(effectiveValue)) {
            return
          }
          if (isNegated && _isDirectJsxAttributeLiteral(node.parent)) {
            return
          }
          if (_isNonComputedKey(node) || _isInExemptAncestor(node)) {
            return
          }
          const reportNode = isNegated ? node.parent : node
          context.report({
            node: reportNode,
            messageId: 'magicNumber',
            data: { raw: String(effectiveValue) },
          })
          return
        }
        if (typeof node.value === 'string') {
          if (node.value === '') {
            return
          }
          if (
            _isDirective(node)
            || _isImportOrRequirePath(node)
            || _isNonComputedKey(node)
            || _isTypeofComparison(node)
            || _isSortDirection(node)
            || _isInExemptAncestor(node)
          ) {
            return
          }
          context.report({
            node,
            messageId: 'magicString',
            data: { raw: node.value },
          })
        }
      },

      TemplateLiteral(node) {
        if (fnDepth === 0) {
          return
        }
        if (_isDirectJsxAttributeLiteral(node)) {
          return
        }
        if (node.expressions.length > 0 || node.quasis.length !== 1) {
          return
        }
        const cooked = node.quasis[0].value.cooked
        if (!cooked) {
          return
        }
        if (_isInExemptAncestor(node)) {
          return
        }
        context.report({
          node,
          messageId: 'magicString',
          data: { raw: cooked },
        })
      },
    }
  },
}
