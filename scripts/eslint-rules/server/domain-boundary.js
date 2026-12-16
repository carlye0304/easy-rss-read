'use strict'

/**
 * 约束 apps/server/src/domains/<domain>/domain/ 保持纯粹的业务领域层：
 * 禁止导入 better-sqlite3、hono、@hono/*、lru-cache、node:fs、node:http 等基建包；
 * 禁止反向导入 application/、infrastructure/、config/、infra/、routes/、flows/、gateway/；
 * 禁止模块顶层持有可变状态（let/var 或空 Map/Set/WeakMap/WeakSet）；
 * 禁止裸调 Math.random() 与非参数默认值的 Date.now()。
 */

const path = require('node:path')

const SERVER_DOMAINS_PREFIX = 'apps/server/src/domains/'
const FORBIDDEN_PACKAGES = new Set([
  'better-sqlite3',
  'hono',
  '@hono/node-server',
  'lru-cache',
  'fs',
  'http',
  'https',
  'net',
  'node:fs',
  'node:http',
  'node:https',
  'node:net',
  'node:child_process',
])
const FORBIDDEN_SRC_PREFIXES = [
  { prefix: 'apps/server/src/config/', label: '运行时配置 config' },
  { prefix: 'apps/server/src/infra/', label: '基础设施 infra' },
  { prefix: 'apps/server/src/routes/', label: '路由 routes' },
  { prefix: 'apps/server/src/flows/', label: '跨领域编排 flows' },
  { prefix: 'apps/server/src/gateway/', label: '外部网关 gateway' },
]
const MUTABLE_CONTAINERS = new Set(['Map', 'Set', 'WeakMap', 'WeakSet'])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _stripExt(relPath) {
  if (relPath.endsWith('.ts') || relPath.endsWith('.js')) {
    return relPath.slice(0, -3)
  }
  return relPath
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

function _isEmptyMutableContainer(node) {
  const expr = _unwrapExpr(node)
  return Boolean(
    expr
    && expr.type === 'NewExpression'
    && expr.callee.type === 'Identifier'
    && MUTABLE_CONTAINERS.has(expr.callee.name)
    && (!expr.arguments || expr.arguments.length === 0),
  )
}

function _isFunctionParamDefault(callNode) {
  const parent = callNode.parent
  if (!parent || parent.type !== 'AssignmentPattern' || parent.right !== callNode) {
    return false
  }
  const fnNode = parent.parent
  return Boolean(
    fnNode
    && (
      fnNode.type === 'FunctionDeclaration'
      || fnNode.type === 'FunctionExpression'
      || fnNode.type === 'ArrowFunctionExpression'
    )
    && Array.isArray(fnNode.params)
    && fnNode.params.includes(parent),
  )
}

function _parseDomainFile(filename, cwd) {
  if (!filename || filename === '<input>' || filename === '<text>') {
    return null
  }
  const rel = _toPosix(path.relative(cwd, filename))
  if (!rel.startsWith(SERVER_DOMAINS_PREFIX) || rel.endsWith('.d.ts')) {
    return null
  }
  const parts = rel.slice(SERVER_DOMAINS_PREFIX.length).split('/')
  if (parts.length < 3 || parts[1] !== 'domain') {
    return null
  }
  return { rel, domain: parts[0] }
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce DDD purity boundaries on apps/server/src/domains/*/domain/',
    },
    schema: [],
    messages: {
      tsOnly:
        '后端领域层只允许 TypeScript（.ts），禁止保留 .js 文件（{{file}}）。',
      forbiddenPackage:
        '后端 domain/ 层禁止导入基础设施或框架包「{{pkg}}」，请将技术 IO 留在 infrastructure/ 或 gateway/。',
      forbiddenLayer:
        '后端 domain/ 层禁止导入{{layer}}模块「{{target}}」，领域层只放纯业务规则。',
      noImplicitClock:
        '后端 domain/ 层禁止直接调用 Date.now()，请通过参数传入当前时间（仅允许作为参数默认值）。',
      noImplicitRandom:
        '后端 domain/ 层禁止直接调用 Math.random()，请由应用层或基础设施层注入随机值。',
      noMutableState:
        '后端 domain/ 层禁止在模块顶层持有可变状态（{{reason}}）。',
    },
  },

  create(context) {
    const info = _parseDomainFile(context.filename, context.cwd)
    if (!info) {
      return {}
    }
    const fileDir = path.dirname(context.filename)

    function _checkSource(sourceNode) {
      if (!sourceNode || typeof sourceNode.value !== 'string') {
        return
      }
      const spec = sourceNode.value
      if (FORBIDDEN_PACKAGES.has(spec) || spec.startsWith('hono/')) {
        context.report({
          node: sourceNode,
          messageId: 'forbiddenPackage',
          data: { pkg: spec },
        })
        return
      }
      let rel = null
      if (spec.startsWith('@/')) {
        rel = _stripExt(`apps/server/src/${spec.slice(2)}`)
      } else if (spec.startsWith('.')) {
        rel = _stripExt(_toPosix(path.relative(context.cwd, path.resolve(fileDir, spec))))
      }
      if (!rel) {
        return
      }
      const withSlash = `${rel}/`
      for (const item of FORBIDDEN_SRC_PREFIXES) {
        if (withSlash.startsWith(item.prefix)) {
          context.report({
            node: sourceNode,
            messageId: 'forbiddenLayer',
            data: { layer: item.label, target: rel },
          })
          return
        }
      }
      if (rel.startsWith(SERVER_DOMAINS_PREFIX)) {
        const targetParts = rel.slice(SERVER_DOMAINS_PREFIX.length).split('/')
        if (targetParts[1] === 'application' || targetParts[1] === 'infrastructure') {
          context.report({
            node: sourceNode,
            messageId: 'forbiddenLayer',
            data: { layer: targetParts[1], target: rel },
          })
        }
      }
    }

    return {
      Program(node) {
        if (!info.rel.endsWith('.ts')) {
          context.report({
            node,
            messageId: 'tsOnly',
            data: { file: info.rel },
          })
        }
        for (const stmt of node.body) {
          const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
          if (!decl || decl.type !== 'VariableDeclaration') {
            continue
          }
          if (decl.kind === 'let' || decl.kind === 'var') {
            context.report({
              node: decl,
              messageId: 'noMutableState',
              data: { reason: `${decl.kind} 变量` },
            })
            continue
          }
          for (const item of decl.declarations) {
            if (_isEmptyMutableContainer(item.init)) {
              context.report({
                node: item,
                messageId: 'noMutableState',
                data: { reason: `空 ${_unwrapExpr(item.init).callee.name} 容器` },
              })
            }
          }
        }
      },
      ImportDeclaration(node) {
        _checkSource(node.source)
      },
      ExportNamedDeclaration(node) {
        _checkSource(node.source)
      },
      ExportAllDeclaration(node) {
        _checkSource(node.source)
      },
      CallExpression(node) {
        if (
          node.callee.type === 'MemberExpression'
          && !node.callee.computed
          && node.callee.object.type === 'Identifier'
          && node.callee.property.type === 'Identifier'
        ) {
          if (node.callee.object.name === 'Date' && node.callee.property.name === 'now') {
            if (!_isFunctionParamDefault(node)) {
              context.report({ node, messageId: 'noImplicitClock' })
            }
            return
          }
          if (node.callee.object.name === 'Math' && node.callee.property.name === 'random') {
            context.report({ node, messageId: 'noImplicitRandom' })
          }
        }
      },
    }
  },
}
