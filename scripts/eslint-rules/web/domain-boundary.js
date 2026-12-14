'use strict'

/**
 * 约束前端 apps/web/src/domain/ 纯业务领域层的零框架、零宿主 IO 纯粹性边界：
 * 禁止导入 React、DOM 组件库、Capacitor 或上层目录（views/components/store/api/styles）；
 * 禁止访问浏览器/宿主 IO 全局对象（window / document / localStorage / fetch / navigator / console）；
 * 禁止隐式读取系统时钟（Date.now / new Date）或随机数（Math.random）；
 * 禁止模块顶层持有可变状态（let/var 或空 Map/Set/WeakMap/WeakSet）。
 */

const path = require('node:path')

const DOMAIN_PREFIX = 'apps/web/src/domain/'
const FORBIDDEN_PACKAGES = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'lucide-react',
  '@capacitor/core',
  '@capacitor/cli',
])
const FORBIDDEN_HOST_GLOBALS = new Set([
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'fetch',
  'XMLHttpRequest',
  'location',
  'history',
])
const MUTABLE_CONTAINERS = new Set(['Map', 'Set', 'WeakMap', 'WeakSet'])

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

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: '约束 apps/web/src/domain/ 保持纯 TypeScript、零外部 UI 框架依赖、零宿主 IO、无可变全局状态',
    },
    schema: [],
    messages: {
      forbiddenPackage:
        '前端 domain/ 层禁止导入 UI 框架或宿主包「{{pkg}}」，请保持纯业务规则零外部框架依赖。',
      noHostApi:
        '前端 domain/ 层禁止访问浏览器或网络宿主 API（{{api}}），副作用与 IO 请留在 api/、store/ 或 views/。',
      noImplicitClock:
        '前端 domain/ 层禁止直接调用 Date.now() 或无参 new Date()，请由调用方显式传入时间戳保证纯函数可测。',
      noImplicitRandom:
        '前端 domain/ 层禁止调用 Math.random()，请由上层生成并传入随机值。',
      noConsoleCall:
        '前端 domain/ 层禁止调用 console.{{method}}() 产生日志副作用。',
      noMutableState:
        '前端 domain/ 层禁止在模块顶层持有可变状态（{{reason}}），响应式状态请收敛至 store/。',
    },
  },
  create(context) {
    if (!context.filename || context.filename === '<input>' || context.filename === '<text>') {
      return {}
    }
    const currentRel = _toPosix(path.relative(context.cwd, context.filename))
    if (!currentRel.startsWith(DOMAIN_PREFIX) || currentRel.endsWith('.d.ts')) {
      return {}
    }

    function _checkPkg(sourceNode) {
      if (!sourceNode || typeof sourceNode.value !== 'string') return
      const spec = sourceNode.value
      if (FORBIDDEN_PACKAGES.has(spec) || spec.startsWith('react/') || spec.startsWith('@capacitor/')) {
        context.report({
          node: sourceNode,
          messageId: 'forbiddenPackage',
          data: { pkg: spec },
        })
      }
    }

    return {
      Program(node) {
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
              const containerName = _unwrapExpr(item.init).callee.name
              context.report({
                node: item,
                messageId: 'noMutableState',
                data: { reason: `空 ${containerName} 容器` },
              })
            }
          }
        }
      },
      ImportDeclaration(node) {
        _checkPkg(node.source)
      },
      ExportNamedDeclaration(node) {
        _checkPkg(node.source)
      },
      ExportAllDeclaration(node) {
        _checkPkg(node.source)
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && FORBIDDEN_HOST_GLOBALS.has(node.callee.name)) {
          context.report({
            node,
            messageId: 'noHostApi',
            data: { api: `${node.callee.name}()` },
          })
          return
        }
        if (
          node.callee.type === 'MemberExpression'
          && !node.callee.computed
          && node.callee.object.type === 'Identifier'
          && node.callee.property.type === 'Identifier'
        ) {
          if (node.callee.object.name === 'Date' && node.callee.property.name === 'now') {
            context.report({ node, messageId: 'noImplicitClock' })
            return
          }
          if (node.callee.object.name === 'Math' && node.callee.property.name === 'random') {
            context.report({ node, messageId: 'noImplicitRandom' })
            return
          }
          if (node.callee.object.name === 'console') {
            context.report({
              node,
              messageId: 'noConsoleCall',
              data: { method: node.callee.property.name },
            })
          }
        }
      },
      NewExpression(node) {
        if (node.callee.type === 'Identifier' && FORBIDDEN_HOST_GLOBALS.has(node.callee.name)) {
          context.report({
            node,
            messageId: 'noHostApi',
            data: { api: `new ${node.callee.name}()` },
          })
          return
        }
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'Date'
          && (!node.arguments || node.arguments.length === 0)
        ) {
          context.report({ node, messageId: 'noImplicitClock' })
        }
      },
      MemberExpression(node) {
        if (node.object.type === 'Identifier' && FORBIDDEN_HOST_GLOBALS.has(node.object.name)) {
          context.report({
            node,
            messageId: 'noHostApi',
            data: { api: `${node.object.name}.*` },
          })
        }
      },
    }
  },
}
