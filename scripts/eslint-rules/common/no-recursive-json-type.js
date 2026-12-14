'use strict'

/**
 * 禁止在业务与后端代码中手写递归泛 JSON 字典类型（如 JsonVal / JsonObj / JsonData / JsonNode）
 * 及宽泛的 z.json() Schema：
 * 1. 通过 AST 结构识别同文件内的自引用或互引用类型环：当环内包含直接开放字符串索引签名
 *    （[key: string]: ...、{ [K in string]: ... }、Record<string, ...> 或 interface extends Record<string, ...>）
 *    且其值引用环内类型，同时环内联合分支汇集至少 2 种非 null JSON 原始类型（string / number / boolean）时拦截；
 * 2. 合法的固定字段递归领域树（含 children: Record<string, Node>）、可空单类型递归映射
 *    （{ [k: string]: string | null | Tree }）与非递归浅层标量字典（如 ErrorMeta）均不受影响；
 * 3. 可选拦截来自 zod / zod/* 导入绑定的 z.json() / json()（默认开启），引导在边界声明具名业务 Zod 对象结构。
 */

const NON_NULL_JSON_PRIMITIVES = new Set([
  'TSStringKeyword',
  'TSNumberKeyword',
  'TSBooleanKeyword',
])

const WRAPPER_UTILITY_TYPES = new Set(['Readonly', 'Partial', 'Required'])

const RECORD_TYPE_NAME = 'Record'

const ZOD_PACKAGE = 'zod'
const ZOD_SUBPATH_PREFIX = 'zod/'

const MIN_JSON_PRIMITIVES = 2

const SKIP_AST_KEYS = new Set(['parent', 'loc', 'range', 'tokens', 'comments'])

const MESSAGES = Object.freeze({
  noRecursiveJsonType:
    '禁止手写递归泛 JSON 字典类型「{{name}}」；请使用具名领域结构、封闭联合类型或边界 Zod Schema 明确约束数据结构。',
  noZodJson:
    '禁止使用宽泛的 z.json() 接收任意 JSON；请声明明确字段的具名 Zod 对象结构。',
})

function _typeNameText(typeName) {
  if (!typeName) {
    return null
  }
  if (typeName.type === 'Identifier') {
    return typeName.name
  }
  return null
}

function _typeArgsOf(refNode) {
  const args = refNode.typeArguments || refNode.typeParameters
  return args && Array.isArray(args.params) ? args.params : []
}

function _walkAst(node, visitor) {
  if (!node || typeof node !== 'object') {
    return
  }
  if (visitor(node) === false) {
    return
  }
  for (const key of Object.keys(node)) {
    if (SKIP_AST_KEYS.has(key)) {
      continue
    }
    const child = node[key]
    if (Array.isArray(child)) {
      for (const item of child) {
        _walkAst(item, visitor)
      }
    } else if (child && typeof child.type === 'string') {
      _walkAst(child, visitor)
    }
  }
}

function _collectRefs(roots) {
  const refs = new Set()
  for (const root of roots) {
    _walkAst(root, (node) => {
      if (node.type === 'TSTypeReference') {
        const name = _typeNameText(node.typeName)
        if (name) {
          refs.add(name)
        }
      } else if (node.type === 'TSInterfaceHeritage') {
        const name = _typeNameText(node.expression)
        if (name) {
          refs.add(name)
        }
      }
    })
  }
  return refs
}

function _isStringIndexSignature(node) {
  if (!node || node.type !== 'TSIndexSignature' || !Array.isArray(node.parameters)) {
    return false
  }
  const param = node.parameters[0]
  return Boolean(
    param
    && param.typeAnnotation
    && param.typeAnnotation.typeAnnotation
    && param.typeAnnotation.typeAnnotation.type === 'TSStringKeyword',
  )
}

function _isStringMappedType(node) {
  if (!node || node.type !== 'TSMappedType') {
    return false
  }
  const constraint = node.constraint || (node.typeParameter && node.typeParameter.constraint)
  return Boolean(constraint && constraint.type === 'TSStringKeyword')
}

function _extractRecordValue(name, params) {
  if (name === RECORD_TYPE_NAME && params.length === 2 && params[0].type === 'TSStringKeyword') {
    return params[1]
  }
  return null
}

/**
 * 收集类型体或接口继承链上直接存在的开放字符串索引值节点，
 * 跳过固定具名属性/方法签名，避免将含固定字段的递归领域 AST 误判为泛 JSON。
 */
function _collectOpenIndexValueNodes(roots) {
  const valueNodes = []
  for (const root of roots) {
    _walkAst(root, (node) => {
      if (node.type === 'TSPropertySignature' || node.type === 'TSMethodSignature') {
        return false
      }
      if (_isStringIndexSignature(node)) {
        if (node.typeAnnotation && node.typeAnnotation.typeAnnotation) {
          valueNodes.push(node.typeAnnotation.typeAnnotation)
        }
        return false
      }
      if (_isStringMappedType(node)) {
        if (node.typeAnnotation) {
          valueNodes.push(node.typeAnnotation)
        }
        return false
      }
      if (node.type === 'TSTypeReference') {
        const name = _typeNameText(node.typeName)
        const valNode = _extractRecordValue(name, _typeArgsOf(node))
        if (valNode) {
          valueNodes.push(valNode)
          return false
        }
        return undefined
      }
      if (node.type === 'TSInterfaceHeritage') {
        const name = _typeNameText(node.expression)
        const valNode = _extractRecordValue(name, _typeArgsOf(node))
        if (valNode) {
          valueNodes.push(valNode)
          return false
        }
      }
      return undefined
    })
  }
  return valueNodes
}

/**
 * 收集类型别名/索引值中出现在联合分支里的非 null JSON 原始类型与引用的局部标量别名，
 * 跳过固定具名字段（TSPropertySignature）并穿透 Readonly/Partial/Required 包装。
 */
function _collectUnionPrimitives(root, inUnionContext) {
  const primitives = new Set()
  const unionRefs = new Set()

  function _visit(node, isUnion) {
    if (!node || typeof node !== 'object') {
      return
    }
    if (node.type === 'TSPropertySignature' || node.type === 'TSMethodSignature') {
      return
    }
    if (node.type === 'TSUnionType') {
      for (const member of node.types) {
        _visit(member, true)
      }
      return
    }
    if (node.type === 'TSParenthesizedType' || node.type === 'TSTypeOperator') {
      _visit(node.typeAnnotation, isUnion)
      return
    }
    if (node.type === 'TSTypeReference') {
      const name = _typeNameText(node.typeName)
      const params = _typeArgsOf(node)
      if (WRAPPER_UTILITY_TYPES.has(name) && params.length === 1) {
        _visit(params[0], isUnion)
        return
      }
      if (isUnion && name) {
        unionRefs.add(name)
      }
      return
    }
    if (isUnion && NON_NULL_JSON_PRIMITIVES.has(node.type)) {
      primitives.add(node.type)
    }
  }

  _visit(root, inUnionContext)
  return { primitives, unionRefs }
}

function _buildReachable(start, graph) {
  const visited = new Set()
  const queue = [...(graph.get(start) || [])]
  while (queue.length > 0) {
    const next = queue.shift()
    if (visited.has(next)) {
      continue
    }
    visited.add(next)
    for (const neighbor of graph.get(next) || []) {
      if (!visited.has(neighbor)) {
        queue.push(neighbor)
      }
    }
  }
  return visited
}

function _reachesAny(startNames, targetSet, reachMap) {
  for (const name of startNames) {
    if (targetSet.has(name)) {
      return true
    }
    const reached = reachMap.get(name)
    if (!reached) {
      continue
    }
    for (const candidate of targetSet) {
      if (reached.has(candidate)) {
        return true
      }
    }
  }
  return false
}

function _collectScalarAliasPrimitives(info, declMap) {
  const seen = new Set()
  const prims = new Set()

  function _expand(name) {
    if (seen.has(name)) {
      return
    }
    seen.add(name)
    const entry = declMap.get(name)
    if (!entry || entry.node.type !== 'TSTypeAliasDeclaration') {
      return
    }
    // 该别名本身已作为外层联合分支出现，允许识别单原始类型别名（如 type Str = string）。
    const { primitives, unionRefs } = _collectUnionPrimitives(entry.body, true)
    for (const prim of primitives) {
      prims.add(prim)
    }
    for (const ref of unionRefs) {
      _expand(ref)
    }
  }

  _expand(info.name)
  return prims
}

function _collectCyclePrimitives(cycle, declMap) {
  const prims = new Set()
  const refQueue = []

  for (const name of cycle) {
    const info = declMap.get(name)
    const fromBody = _collectUnionPrimitives(info.body, false)
    for (const prim of fromBody.primitives) {
      prims.add(prim)
    }
    for (const ref of fromBody.unionRefs) {
      refQueue.push(ref)
    }
    for (const valNode of info.openIndexValues) {
      const fromVal = _collectUnionPrimitives(valNode, false)
      for (const prim of fromVal.primitives) {
        prims.add(prim)
      }
      for (const ref of fromVal.unionRefs) {
        refQueue.push(ref)
      }
    }
  }

  for (const ref of refQueue) {
    if (cycle.has(ref) || !declMap.has(ref)) {
      continue
    }
    for (const prim of _collectScalarAliasPrimitives(declMap.get(ref), declMap)) {
      prims.add(prim)
    }
  }

  return prims
}

function _hasCyclicOpenIndex(cycle, declMap, reachMap) {
  for (const name of cycle) {
    const info = declMap.get(name)
    for (const valNode of info.openIndexValues) {
      const valRefs = _collectRefs([valNode])
      if (_reachesAny(valRefs, cycle, reachMap)) {
        return true
      }
    }
  }
  return false
}

function _extractDecls(programNode) {
  const declMap = new Map()
  for (const stmt of programNode.body) {
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
    if (!decl) {
      continue
    }
    if (decl.type === 'TSTypeAliasDeclaration' && decl.id && decl.id.type === 'Identifier') {
      const name = decl.id.name
      const roots = [decl.typeAnnotation]
      declMap.set(name, {
        name,
        node: decl,
        body: decl.typeAnnotation,
        refs: _collectRefs(roots),
        openIndexValues: _collectOpenIndexValueNodes(roots),
      })
    } else if (decl.type === 'TSInterfaceDeclaration' && decl.id && decl.id.type === 'Identifier') {
      const name = decl.id.name
      const heritage = Array.isArray(decl.extends) ? decl.extends : []
      const roots = [decl.body, ...heritage]
      declMap.set(name, {
        name,
        node: decl,
        body: decl.body,
        refs: _collectRefs(roots),
        openIndexValues: _collectOpenIndexValueNodes(roots),
      })
    }
  }
  return declMap
}

function _findBadCycles(declMap) {
  const graph = new Map()
  for (const [name, info] of declMap) {
    const localRefs = new Set()
    for (const ref of info.refs) {
      if (declMap.has(ref)) {
        localRefs.add(ref)
      }
    }
    graph.set(name, localRefs)
  }

  const reachMap = new Map()
  for (const name of declMap.keys()) {
    reachMap.set(name, _buildReachable(name, graph))
  }

  const flagged = new Set()
  const visitedCycles = new Set()

  for (const name of declMap.keys()) {
    const reach = reachMap.get(name)
    if (!reach.has(name) || visitedCycles.has(name)) {
      continue
    }
    const cycle = new Set([name])
    for (const other of reach) {
      if (reachMap.get(other).has(name)) {
        cycle.add(other)
      }
    }
    for (const member of cycle) {
      visitedCycles.add(member)
    }
    if (!_hasCyclicOpenIndex(cycle, declMap, reachMap)) {
      continue
    }
    const primitives = _collectCyclePrimitives(cycle, declMap)
    if (primitives.size >= MIN_JSON_PRIMITIVES) {
      for (const member of cycle) {
        flagged.add(member)
      }
    }
  }

  return flagged
}

function _isZodSource(spec) {
  return spec === ZOD_PACKAGE || spec.startsWith(ZOD_SUBPATH_PREFIX)
}

function _collectZodBindings(programNode) {
  const zodObjects = new Set()
  const zodJsonFns = new Set()

  for (const stmt of programNode.body) {
    if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') {
      continue
    }
    if (!stmt.source || typeof stmt.source.value !== 'string' || !_isZodSource(stmt.source.value)) {
      continue
    }
    for (const spec of stmt.specifiers) {
      if (spec.importKind === 'type') {
        continue
      }
      if (spec.type === 'ImportDefaultSpecifier' || spec.type === 'ImportNamespaceSpecifier') {
        zodObjects.add(spec.local.name)
      } else if (spec.type === 'ImportSpecifier' && spec.imported.type === 'Identifier') {
        if (spec.imported.name === 'z') {
          zodObjects.add(spec.local.name)
        } else if (spec.imported.name === 'json') {
          zodJsonFns.add(spec.local.name)
        }
      }
    }
  }

  return { zodObjects, zodJsonFns }
}

function _isZodJsonCall(node, bindings) {
  if (!node || !node.callee) {
    return false
  }
  if (node.callee.type === 'Identifier') {
    return bindings.zodJsonFns.has(node.callee.name)
  }
  return Boolean(
    node.callee.type === 'MemberExpression'
    && !node.callee.computed
    && node.callee.object.type === 'Identifier'
    && bindings.zodObjects.has(node.callee.object.name)
    && node.callee.property.type === 'Identifier'
    && node.callee.property.name === 'json',
  )
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow hand-rolled recursive generic JSON dictionary types and untyped z.json() schemas',
    },
    schema: [
      {
        type: 'object',
        properties: {
          forbidZodJson: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    ],
    messages: MESSAGES,
  },

  create(context) {
    const option = context.options[0] || {}
    const forbidZodJson = option.forbidZodJson !== false
    let zodBindings = { zodObjects: new Set(), zodJsonFns: new Set() }

    return {
      Program(node) {
        zodBindings = _collectZodBindings(node)
        const declMap = _extractDecls(node)
        const flagged = _findBadCycles(declMap)
        for (const name of flagged) {
          const info = declMap.get(name)
          context.report({
            node: info.node.id,
            messageId: 'noRecursiveJsonType',
            data: { name },
          })
        }
      },
      CallExpression(node) {
        if (forbidZodJson && _isZodJsonCall(node, zodBindings)) {
          context.report({
            node,
            messageId: 'noZodJson',
          })
        }
      },
    }
  },
}
