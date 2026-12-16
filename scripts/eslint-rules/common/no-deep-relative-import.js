'use strict'

/**
 * 统一约束路径别名、跨包引用与父级相对路径深度：
 * 禁止跨越当前 workspace 子包边界写相对路径（跨包共享统一走 @easy-rss/shared）；
 * 禁止使用超过 2 层的父级相对路径（即禁止 >= 3 个 `..`，如 `../../../`），统一改用 `@/` 别名；
 * test/ 目录引用同包 src/ 时统一改用 `@/` 别名。
 */

const path = require('node:path')

const MAX_PARENT_TRAVERSALS = 2
const WORKSPACE_ROOTS = [
  { root: 'apps/server/', src: 'apps/server/src/', test: 'apps/server/test/' },
  { root: 'apps/web/', src: 'apps/web/src/', test: 'apps/web/test/' },
  { root: 'packages/shared/', src: 'packages/shared/src/', test: 'packages/shared/test/' },
]
const MOCK_MODULE_METHODS = new Set(['mock', 'doMock', 'unmock', 'importActual'])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _countParentSegments(spec) {
  if (typeof spec !== 'string' || !spec.startsWith('.')) {
    return 0
  }
  const parts = spec.split('/')
  let count = 0
  for (const part of parts) {
    if (part === '..') {
      count += 1
    }
  }
  return count
}

function _workspaceForRel(rel) {
  for (const item of WORKSPACE_ROOTS) {
    if (rel.startsWith(item.root)) {
      return item
    }
  }
  return null
}

function _resolveTargetRel(filename, cwd, spec) {
  if (!filename || filename === '<input>' || filename === '<text>') {
    return null
  }
  const abs = path.resolve(path.dirname(filename), spec)
  return _toPosix(path.relative(cwd, abs))
}

function _aliasForRel(rel, ws) {
  if (!rel || !ws) return null
  if (rel.startsWith(ws.src)) {
    return `@/${rel.slice(ws.src.length)}`
  }
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    fixable: 'code',
    docs: {
      description: '禁止使用 3 层及以上父级相对路径与跨子包相对路径，强制改用 @/ 别名或 @easy-rss/shared',
    },
    schema: [],
    messages: {
      tooDeep:
        '相对路径「{{spec}}」包含 {{count}} 个 `..`（最多允许 2 个），请改用 `@/` 别名（如「{{suggested}}」）。',
      useSrcAlias:
        '测试文件禁止用相对路径「{{spec}}」跨入 src/，请统一改用 `@/` 别名（「{{suggested}}」）。',
      crossWorkspace:
        '禁止用相对路径「{{spec}}」跨出子包边界「{{root}}」；跨包共享契约请统一从 `@easy-rss/shared` 导入。',
    },
  },
  create(context) {
    const filename = context.filename
    const isRealFile = Boolean(filename && filename !== '<input>' && filename !== '<text>')
    const currentRel = isRealFile ? _toPosix(path.relative(context.cwd, filename)) : ''
    const currentWs = _workspaceForRel(currentRel)
    const isTestFile = Boolean(currentWs && currentRel.startsWith(currentWs.test))

    function _checkLiteral(node) {
      if (!node || node.type !== 'Literal' || typeof node.value !== 'string') {
        return
      }
      const spec = node.value
      const count = _countParentSegments(spec)
      if (count === 0) {
        return
      }
      const targetRel = _resolveTargetRel(filename, context.cwd, spec)
      if (currentWs && targetRel && !targetRel.startsWith(currentWs.root)) {
        context.report({
          node,
          messageId: 'crossWorkspace',
          data: { spec, root: currentWs.root },
        })
        return
      }

      const suggested = _aliasForRel(targetRel, currentWs)
      const quote = typeof node.raw === 'string' && node.raw[0] === '"' ? '"' : '\''

      if (isTestFile && currentWs && targetRel && targetRel.startsWith(currentWs.src) && suggested) {
        context.report({
          node,
          messageId: 'useSrcAlias',
          data: { spec, suggested },
          fix: (fixer) => fixer.replaceText(node, `${quote}${suggested}${quote}`),
        })
        return
      }

      if (count <= MAX_PARENT_TRAVERSALS) {
        return
      }
      if (isTestFile && !suggested) {
        return
      }
      context.report({
        node,
        messageId: 'tooDeep',
        data: {
          spec,
          count: String(count),
          suggested: suggested || '@/',
        },
        fix: suggested ? (fixer) => fixer.replaceText(node, `${quote}${suggested}${quote}`) : undefined,
      })
    }

    return {
      ImportDeclaration(node) {
        _checkLiteral(node.source)
      },
      ExportNamedDeclaration(node) {
        _checkLiteral(node.source)
      },
      ExportAllDeclaration(node) {
        _checkLiteral(node.source)
      },
      ImportExpression(node) {
        _checkLiteral(node.source)
      },
      CallExpression(node) {
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'require'
          && node.arguments.length === 1
        ) {
          _checkLiteral(node.arguments[0])
          return
        }
        if (
          isTestFile
          && node.callee.type === 'MemberExpression'
          && !node.callee.computed
          && node.callee.object.type === 'Identifier'
          && (node.callee.object.name === 'vi' || node.callee.object.name === 'jest')
          && node.callee.property.type === 'Identifier'
          && MOCK_MODULE_METHODS.has(node.callee.property.name)
          && node.arguments.length >= 1
        ) {
          _checkLiteral(node.arguments[0])
        }
      },
    }
  },
}
