'use strict'

/**
 * 约束后端 HTTP 接口与配置入参的 Zod schema 必须声明清晰上限：
 * 1. 每个 z.string() 链必须包含 .max()、.length()、内置定长格式（如 .uuid() / .email() / .datetime()），
 *    或通过 .pipe(...) 接入带上限/定长格式的 Zod schema；
 * 2. 每个 z.array(...) 链必须包含 .max() 或 .length()，或通过 .pipe(...) 接入带上限的数组 schema；
 * 3. 请求对象中名为 pageSize / limit / take 与 page / offset 的分页数值字段必须显式声明 .max() 或 .lte() 上限，防止超大分页拉爆响应或拖垮深分页查询；
 * 4. 请求对象中必填的 *Id 字符串字段（非 optional/nullish/nullable/default）必须声明非空下限并拒绝纯空格（如 .trim().min(1) / .refine() / .uuid()），防止空串或空白串穿透白查库；
 * 5. 豁免键名或变量名为 token（不区分大小写）的 z.string() 透传字段（由前置鉴权中间件校验 JWT）。
 */

const STRING_BOUNDS = new Set([
  'max',
  'length',
  'uuid',
  'cuid',
  'cuid2',
  'ulid',
  'email',
  'datetime',
  'date',
  'time',
  'ip',
  'cidr',
  'jwt',
  'e164',
])

const EXACT_ID_METHODS = new Set([
  'uuid',
  'cuid',
  'cuid2',
  'ulid',
  'email',
  'datetime',
  'date',
  'time',
  'ip',
  'cidr',
  'jwt',
  'e164',
  'refine',
  'superRefine',
])
const OPTIONAL_WRAPPER_METHODS = new Set(['optional', 'nullish', 'nullable', 'default'])

const ARRAY_BOUNDS = new Set(['max', 'length'])
const NUMBER_BOUNDS = new Set(['max', 'lte'])
const PAGE_SIZE_KEYS = new Set(['pageSize', 'limit', 'take'])
const PAGE_OFFSET_KEYS = new Set(['page', 'offset'])

const FIXED_ZOD_FACTORIES = new Set([
  'uuid',
  'cuid',
  'cuid2',
  'ulid',
  'email',
  'ipv4',
  'ipv6',
  'cidrv4',
  'cidrv6',
  'e164',
  'jwt',
  'enum',
  'literal',
])

const FIXED_ZOD_ISO_FACTORIES = new Set(['datetime', 'date', 'time', 'duration'])

function _propKeyName(prop) {
  if (!prop || prop.type !== 'Property' || prop.computed) {
    return null
  }
  if (prop.key.type === 'Identifier') {
    return prop.key.name
  }
  if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') {
    return prop.key.value
  }
  return null
}

function _isZodCall(node, methodName) {
  return Boolean(
    node
    && node.type === 'CallExpression'
    && node.callee.type === 'MemberExpression'
    && !node.callee.computed
    && node.callee.object.type === 'Identifier'
    && node.callee.object.name === 'z'
    && node.callee.property.type === 'Identifier'
    && node.callee.property.name === methodName,
  )
}

function _isZodCoerceCall(node, methodName) {
  return Boolean(
    node
    && node.type === 'CallExpression'
    && node.callee.type === 'MemberExpression'
    && !node.callee.computed
    && node.callee.property.type === 'Identifier'
    && node.callee.property.name === methodName
    && node.callee.object.type === 'MemberExpression'
    && !node.callee.object.computed
    && node.callee.object.object.type === 'Identifier'
    && node.callee.object.object.name === 'z'
    && node.callee.object.property.type === 'Identifier'
    && node.callee.object.property.name === 'coerce',
  )
}

function _isFixedZodExpr(node) {
  if (!node || node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.computed) {
    return false
  }
  const obj = node.callee.object
  const prop = node.callee.property
  if (prop.type !== 'Identifier') {
    return false
  }
  if (obj.type === 'Identifier' && obj.name === 'z' && FIXED_ZOD_FACTORIES.has(prop.name)) {
    return true
  }
  if (
    obj.type === 'MemberExpression'
    && !obj.computed
    && obj.object.type === 'Identifier'
    && obj.object.name === 'z'
    && obj.property.type === 'Identifier'
    && obj.property.name === 'iso'
    && FIXED_ZOD_ISO_FACTORIES.has(prop.name)
  ) {
    return true
  }
  return false
}

function _unwrapChainRoot(expr) {
  let cur = expr
  const methods = []
  while (cur && cur.type === 'CallExpression' && cur.callee.type === 'MemberExpression' && !cur.callee.computed) {
    if (cur.callee.property.type === 'Identifier') {
      methods.push({ name: cur.callee.property.name, call: cur })
    }
    if (cur.callee.object.type === 'Identifier' && cur.callee.object.name === 'z') {
      break
    }
    if (
      cur.callee.object.type === 'MemberExpression'
      && !cur.callee.object.computed
      && cur.callee.object.object.type === 'Identifier'
      && cur.callee.object.object.name === 'z'
    ) {
      break
    }
    cur = cur.callee.object
  }
  return { root: cur, methods }
}

function _isBoundedPipeTarget(arg, kind) {
  if (!arg || arg.type !== 'CallExpression') {
    return false
  }
  const { root, methods } = _unwrapChainRoot(arg)
  if (kind === 'string' && _isFixedZodExpr(root)) {
    return true
  }
  const bounds = kind === 'string'
    ? STRING_BOUNDS
    : kind === 'array'
      ? ARRAY_BOUNDS
      : NUMBER_BOUNDS
  for (const item of methods) {
    if (bounds.has(item.name)) {
      return true
    }
    if (item.name === 'pipe' && item.call.arguments.length >= 1 && _isBoundedPipeTarget(item.call.arguments[0], kind)) {
      return true
    }
  }
  return false
}

function _inspectChain(startCall, kind) {
  const bounds = kind === 'string' ? STRING_BOUNDS : ARRAY_BOUNDS
  let cur = startCall
  let bounded = false
  while (cur.parent && cur.parent.type === 'MemberExpression' && !cur.parent.computed && cur.parent.object === cur) {
    const prop = cur.parent.property
    if (cur.parent.parent && cur.parent.parent.type === 'CallExpression' && cur.parent.parent.callee === cur.parent) {
      const nextCall = cur.parent.parent
      if (prop.type === 'Identifier') {
        if (bounds.has(prop.name)) {
          bounded = true
        } else if (prop.name === 'pipe' && nextCall.arguments.length >= 1 && _isBoundedPipeTarget(nextCall.arguments[0], kind)) {
          bounded = true
        }
      }
      cur = nextCall
    } else {
      break
    }
  }
  return { bounded, top: cur }
}

function _isTokenBinding(topNode) {
  const parent = topNode.parent
  if (!parent) {
    return false
  }
  if (parent.type === 'Property' && parent.value === topNode && !parent.computed) {
    const keyName = _propKeyName(parent)
    if (keyName && keyName.toLowerCase() === 'token') {
      return true
    }
  }
  if (
    parent.type === 'VariableDeclarator'
    && parent.init === topNode
    && parent.id.type === 'Identifier'
    && parent.id.name.toLowerCase() === 'token'
  ) {
    return true
  }
  return false
}

function _analyzeNumberSchema(expr, localNumBounds, seen = new Set()) {
  if (!expr) {
    return null
  }
  if (expr.type === 'Identifier') {
    if (seen.has(expr.name) || !localNumBounds.has(expr.name)) {
      return null
    }
    return localNumBounds.get(expr.name)
  }
  if (expr.type !== 'CallExpression') {
    return null
  }
  const { root, methods } = _unwrapChainRoot(expr)
  let baseBounded = false
  if (_isZodCall(root, 'number') || _isZodCoerceCall(root, 'number')) {
    baseBounded = false
  } else if (root && root.type === 'Identifier' && localNumBounds.has(root.name) && !seen.has(root.name)) {
    baseBounded = localNumBounds.get(root.name)
  } else {
    return null
  }
  if (baseBounded) {
    return true
  }
  for (const item of methods) {
    if (NUMBER_BOUNDS.has(item.name)) {
      return true
    }
    if (item.name === 'pipe' && item.call.arguments.length >= 1 && _isBoundedPipeTarget(item.call.arguments[0], 'number')) {
      return true
    }
  }
  return false
}

function _isInsideZodObject(propNode) {
  const objExpr = propNode.parent
  if (!objExpr || objExpr.type !== 'ObjectExpression') {
    return false
  }
  const callNode = objExpr.parent
  return _isZodCall(callNode, 'object') || _isZodCall(callNode, 'strictObject')
}

function _isIdFieldName(name) {
  return Boolean(name && name.length > 2 && name.endsWith('Id'))
}

function _hasPositiveLenArg(call) {
  const first = call.arguments?.[0]
  if (!first) {
    return false
  }
  if (first.type === 'Literal') {
    return typeof first.value === 'number' && first.value >= 1
  }
  return true
}

function _checkRequiredId(expr) {
  if (!expr || expr.type !== 'CallExpression') {
    return null
  }
  const { root, methods } = _unwrapChainRoot(expr)
  if (!_isZodCall(root, 'string')) {
    return null
  }
  if (methods.some((item) => OPTIONAL_WRAPPER_METHODS.has(item.name))) {
    return null
  }
  let hasMin = false
  let hasTrim = false
  for (const item of methods) {
    if (EXACT_ID_METHODS.has(item.name)) {
      return null
    }
    if (item.name === 'pipe' && item.call.arguments.length >= 1) {
      return null
    }
    if (item.name === 'trim') {
      hasTrim = true
      continue
    }
    if (item.name === 'nonempty') {
      hasMin = true
      continue
    }
    if ((item.name === 'min' || item.name === 'length') && _hasPositiveLenArg(item.call)) {
      hasMin = true
    }
  }
  if (!hasMin) {
    return 'emptyRequiredId'
  }
  return hasTrim ? null : 'untrimmedRequiredId'
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require explicit length, array count, required ID non-empty/trim, and page-size bounds on Zod request and config schemas',
    },
    schema: [],
    messages: {
      unboundedString:
        '接口或配置入参的 z.string() 必须声明长度上限（如 .max() / .length() / .pipe(z.uuid())），防止超大字符串写库或滥用。',
      unboundedArray:
        '接口或配置入参的 z.array() 必须声明元素数量上限（如 .max() / .length()），防止超大数组请求。',
      unboundedPageSize:
        '分页数量字段「{{field}}」的数值 schema 必须显式声明上限（.max() 或 .lte()），防止客户端传入超大单页条数拖垮查询。',
      unboundedPageOffset:
        '分页偏移字段「{{field}}」的数值 schema 必须显式声明上限（.max() 或 .lte()），防止客户端传入超大页码或偏移量拖垮查询。',
      emptyRequiredId:
        '必填标识字段「{{field}}」的 z.string() 必须声明非空下限（如 .trim().min(1) / .length() / .uuid()），防止空字符串穿透接口层白查数据库。',
      untrimmedRequiredId:
        '必填标识字段「{{field}}」的 z.string() 必须同时调用 .trim()（或使用 .refine() / 定长格式校验），防止纯空格字符串绕过 .min(1) 穿透接口层。',
    },
  },

  create(context) {
    const localNumBounds = new Map()

    return {
      Program(programNode) {
        for (const stmt of programNode.body) {
          const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
          if (!decl || decl.type !== 'VariableDeclaration') {
            continue
          }
          for (const item of decl.declarations) {
            if (item.id.type !== 'Identifier' || !item.init) {
              continue
            }
            const res = _analyzeNumberSchema(item.init, localNumBounds)
            if (res !== null) {
              localNumBounds.set(item.id.name, res)
            }
          }
        }
      },

      CallExpression(node) {
        if (_isZodCall(node, 'string')) {
          const { bounded, top } = _inspectChain(node, 'string')
          if (!bounded && !_isTokenBinding(top)) {
            context.report({ node, messageId: 'unboundedString' })
          }
          return
        }
        if (_isZodCall(node, 'array')) {
          const { bounded } = _inspectChain(node, 'array')
          if (!bounded) {
            context.report({ node, messageId: 'unboundedArray' })
          }
        }
      },

      Property(node) {
        const keyName = _propKeyName(node)
        if (!keyName || !_isInsideZodObject(node)) {
          return
        }
        if (_isIdFieldName(keyName)) {
          const idIssue = _checkRequiredId(node.value)
          if (idIssue) {
            context.report({
              node: node.value,
              messageId: idIssue,
              data: { field: keyName },
            })
            return
          }
        }
        const isPageSize = PAGE_SIZE_KEYS.has(keyName)
        const isPageOffset = PAGE_OFFSET_KEYS.has(keyName)
        if (!isPageSize && !isPageOffset) {
          return
        }
        const bounded = _analyzeNumberSchema(node.value, localNumBounds)
        if (bounded === false) {
          context.report({
            node: node.value,
            messageId: isPageSize ? 'unboundedPageSize' : 'unboundedPageOffset',
            data: { field: keyName },
          })
        }
      },
    }
  },
}
