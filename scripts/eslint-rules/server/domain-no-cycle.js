'use strict'

/**
 * 禁止全仓任意子包模块内部出现循环依赖（覆盖 apps/server/src/**、apps/web/src/**、packages/shared/src/**，
 * 含 import / import type / export ... from / require）：
 * 模块必须保持严格单向 DAG，共享基础类型、常量或核心规则下沉为独立叶子模块。
 */

const fs = require('node:fs')
const path = require('node:path')

const SERVER_SRC = 'apps/server/src/'
const SERVER_DOMAINS = 'apps/server/src/domains/'
const WEB_SRC = 'apps/web/src/'
const SHARED_SRC = 'packages/shared/src/'
const ALIAS_PREFIX = '@/'

const SERVER_FLAT_DIRS = new Set([
  'config',
  'flows',
  'gateway',
  'infra',
  'routes',
  'util',
])

const WEB_FLAT_DIRS = new Set([
  'domain',
  'api',
  'store',
  'components',
  'views',
  'util',
  'styles',
])

const DEPS_CACHE = new Map()
const WHITESPACE_CHARS = new Set([' ', '\t', '\n', '\r'])
const DIGIT_MIN = 48
const DIGIT_MAX = 57
const UPPER_MIN = 65
const UPPER_MAX = 90
const LOWER_MIN = 97
const LOWER_MAX = 122

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _scopeInfoFor(relPosix) {
  if (relPosix.startsWith(SERVER_DOMAINS)) {
    const rest = relPosix.slice(SERVER_DOMAINS.length)
    const slash = rest.indexOf('/')
    if (slash <= 0) return null
    const domain = rest.slice(0, slash)
    return {
      srcRoot: SERVER_SRC,
      scopeRoot: `${SERVER_DOMAINS}${domain}/`,
      label: `后端业务域 domains/${domain}/`,
    }
  }
  if (relPosix.startsWith(SERVER_SRC)) {
    const rest = relPosix.slice(SERVER_SRC.length)
    const slash = rest.indexOf('/')
    if (slash <= 0) return null
    const topDir = rest.slice(0, slash)
    if (!SERVER_FLAT_DIRS.has(topDir)) return null
    return {
      srcRoot: SERVER_SRC,
      scopeRoot: `${SERVER_SRC}${topDir}/`,
      label: `后端分层 ${topDir}/`,
    }
  }
  if (relPosix.startsWith(WEB_SRC)) {
    const rest = relPosix.slice(WEB_SRC.length)
    const slash = rest.indexOf('/')
    if (slash <= 0) return null
    const topDir = rest.slice(0, slash)
    if (!WEB_FLAT_DIRS.has(topDir)) return null
    return {
      srcRoot: WEB_SRC,
      scopeRoot: `${WEB_SRC}${topDir}/`,
      label: `前端分层 ${topDir}/`,
    }
  }
  if (relPosix.startsWith(SHARED_SRC)) {
    return {
      srcRoot: SHARED_SRC,
      scopeRoot: SHARED_SRC,
      label: '共享包 packages/shared/src/',
    }
  }
  return null
}

function _isIdentChar(ch) {
  if (!ch) return false
  const code = ch.charCodeAt(0)
  return (
    (code >= DIGIT_MIN && code <= DIGIT_MAX)
    || (code >= UPPER_MIN && code <= UPPER_MAX)
    || (code >= LOWER_MIN && code <= LOWER_MAX)
    || ch === '_'
    || ch === '$'
  )
}

function _skipTrivia(code, start) {
  let i = start
  while (i < code.length) {
    const ch = code[i]
    const next = code[i + 1]
    if (WHITESPACE_CHARS.has(ch)) {
      i += 1
      continue
    }
    if (ch === '/' && next === '/') {
      i += 2
      while (i < code.length && code[i] !== '\n') {
        i += 1
      }
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i + 1 < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        i += 1
      }
      i += 2
      continue
    }
    break
  }
  return i
}

function _readQuotedString(code, start) {
  const quote = code[start]
  if (quote !== '\'' && quote !== '"') {
    return null
  }
  let i = start + 1
  let value = ''
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\' && i + 1 < code.length) {
      value += code[i + 1]
      i += 2
      continue
    }
    if (ch === quote) {
      return { value, nextIdx: i + 1 }
    }
    if (ch === '\n' || ch === '\r') {
      return null
    }
    value += ch
    i += 1
  }
  return null
}

function _skipStringOrTemplate(code, start) {
  const quote = code[start]
  let i = start + 1
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\' && i + 1 < code.length) {
      i += 2
      continue
    }
    if (ch === quote) {
      return i + 1
    }
    i += 1
  }
  return i
}

function _prevNonTriviaChar(code, idx) {
  let i = idx - 1
  while (i >= 0 && WHITESPACE_CHARS.has(code[i])) {
    i -= 1
  }
  return i >= 0 ? code[i] : ''
}

function _scanModuleSpecs(code) {
  const specs = []
  let i = 0
  while (i < code.length) {
    const afterTrivia = _skipTrivia(code, i)
    if (afterTrivia !== i) {
      i = afterTrivia
      continue
    }
    const ch = code[i]
    if (ch === '\'' || ch === '"' || ch === '`') {
      i = _skipStringOrTemplate(code, i)
      continue
    }
    if (!_isIdentChar(ch)) {
      i += 1
      continue
    }
    const start = i
    while (i < code.length && _isIdentChar(code[i])) {
      i += 1
    }
    const word = code.slice(start, i)
    if (word !== 'from' && word !== 'import' && word !== 'require') {
      continue
    }
    if (_prevNonTriviaChar(code, start) === '.') {
      continue
    }
    const cursor = _skipTrivia(code, i)
    if (word === 'from' || word === 'import') {
      const quoted = _readQuotedString(code, cursor)
      if (quoted) {
        specs.push(quoted.value)
        i = quoted.nextIdx
      }
      continue
    }
    if (code[cursor] !== '(') {
      continue
    }
    const argStart = _skipTrivia(code, cursor + 1)
    const quoted = _readQuotedString(code, argStart)
    if (!quoted) {
      continue
    }
    const afterArg = _skipTrivia(code, quoted.nextIdx)
    if (code[afterArg] === ')') {
      specs.push(quoted.value)
      i = afterArg + 1
    }
  }
  return specs
}

function _stripCodeExt(relPath) {
  for (const ext of ['.tsx', '.ts', '.jsx', '.js']) {
    if (relPath.endsWith(ext)) {
      return relPath.slice(0, -ext.length)
    }
  }
  return relPath
}

function _resolveScopeTarget(fromRel, spec, cwd, info) {
  if (typeof spec !== 'string') {
    return null
  }
  let candidateRel = null
  if (spec.startsWith('./') || spec.startsWith('../')) {
    candidateRel = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec))
  } else if (spec.startsWith(ALIAS_PREFIX)) {
    candidateRel = path.posix.normalize(`${info.srcRoot}${spec.slice(ALIAS_PREFIX.length)}`)
  }
  if (!candidateRel || !candidateRel.startsWith(info.scopeRoot)) {
    return null
  }
  const stem = _stripCodeExt(candidateRel)
  const candidates = [
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.js`,
    path.posix.join(stem, 'index.ts'),
    path.posix.join(stem, 'index.tsx'),
    path.posix.join(stem, 'index.js'),
  ]
  for (const target of candidates) {
    if (target !== fromRel && fs.existsSync(path.join(cwd, target))) {
      return target
    }
  }
  return null
}

function _readScopeDeps(relPosix, cwd, info) {
  const abs = path.join(cwd, relPosix)
  let stat
  try {
    stat = fs.statSync(abs)
  } catch {
    return []
  }
  const cached = DEPS_CACHE.get(abs)
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.deps
  }
  const code = fs.readFileSync(abs, 'utf8')
  const deps = []
  for (const spec of _scanModuleSpecs(code)) {
    const target = _resolveScopeTarget(relPosix, spec, cwd, info)
    if (target && !deps.includes(target)) {
      deps.push(target)
    }
  }
  DEPS_CACHE.set(abs, { mtimeMs: stat.mtimeMs, deps })
  return deps
}

function _findCyclePath(startRel, targetRel, cwd, info) {
  const visited = new Set()
  const stack = [startRel, targetRel]

  function _dfs(curr) {
    if (visited.has(curr)) {
      return false
    }
    visited.add(curr)
    for (const next of _readScopeDeps(curr, cwd, info)) {
      if (next === startRel) {
        stack.push(startRel)
        return true
      }
      if (!visited.has(next)) {
        stack.push(next)
        if (_dfs(next)) {
          return true
        }
        stack.pop()
      }
    }
    return false
  }

  return _dfs(targetRel) ? stack : null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow cyclic module imports (including type imports and require) within server, web, and shared scopes',
    },
    schema: [],
    messages: {
      domainCycle:
        '{{scope}}内部禁止出现模块循环依赖（{{cycle}}）；请将共享基础类型、常量或规则下沉为独立叶子模块，保持严格单向无环。',
    },
  },

  create(context) {
    const filename = context.filename
    if (!filename || filename === '<input>' || filename === '<text>') {
      return {}
    }
    const cwd = context.cwd
    const relPosix = _toPosix(path.isAbsolute(filename) ? path.relative(cwd, filename) : filename)
    const info = _scopeInfoFor(relPosix)
    if (!info) {
      return {}
    }

    function _checkSource(sourceNode) {
      if (!sourceNode || typeof sourceNode.value !== 'string') {
        return
      }
      const target = _resolveScopeTarget(relPosix, sourceNode.value, cwd, info)
      if (!target) {
        return
      }
      const cycle = _findCyclePath(relPosix, target, cwd, info)
      if (!cycle) {
        return
      }
      const pretty = cycle.map((item) => item.slice(info.scopeRoot.length)).join(' -> ')
      context.report({
        node: sourceNode,
        messageId: 'domainCycle',
        data: { scope: info.label, cycle: pretty },
      })
    }

    return {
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
          node.callee.type === 'Identifier'
          && node.callee.name === 'require'
          && node.arguments.length === 1
          && node.arguments[0].type === 'Literal'
          && typeof node.arguments[0].value === 'string'
        ) {
          _checkSource(node.arguments[0])
        }
      },
    }
  },
}
