'use strict'

/**
 * 禁止前后端与共享包的 domain/ 导出符号中混入基础设施语义（缓存、存储键、会话、HTTP、SQL 等），
 * 防止把存储实现或网络协议概念包装成业务领域接口。
 */

const path = require('node:path')

const WEB_DOMAIN_PREFIX = 'apps/web/src/domain/'
const SHARED_DOMAIN_PREFIX = 'packages/shared/src/domain/'
const SERVER_DOMAINS_PREFIX = 'apps/server/src/domains/'

function _isDomainFile(rel) {
  if (rel.startsWith(WEB_DOMAIN_PREFIX) || rel.startsWith(SHARED_DOMAIN_PREFIX)) {
    return true
  }
  if (!rel.startsWith(SERVER_DOMAINS_PREFIX)) {
    return false
  }
  const rest = rel.slice(SERVER_DOMAINS_PREFIX.length)
  const parts = rest.split('/')
  return parts.length >= 3 && parts[1] === 'domain'
}

const INFRA_WORDS = new Set([
  'cache',
  'cached',
  'storage',
  'session',
  'http',
  'request',
  'response',
  'token',
  'cookie',
  'endpoint',
  'payload',
  'sql',
  'sqlite',
  'mongo',
  'database',
])

const INFRA_PHRASES = new Set([
  'read path',
  'snapshot key',
  'storage key',
  'cache key',
])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _isUpper(ch) {
  return Boolean(ch) && ch !== ch.toLowerCase() && ch === ch.toUpperCase()
}

function _isLower(ch) {
  return Boolean(ch) && ch !== ch.toUpperCase() && ch === ch.toLowerCase()
}

function _splitIdentifierWords(name) {
  const words = []
  let current = ''
  for (let i = 0; i < name.length; i += 1) {
    const ch = name[i]
    if (ch === '_' || ch === '-') {
      if (current) {
        words.push(current.toLowerCase())
        current = ''
      }
      continue
    }
    const prev = i > 0 ? name[i - 1] : ''
    const next = i + 1 < name.length ? name[i + 1] : ''
    if (current && _isUpper(ch) && (_isLower(prev) || (_isUpper(prev) && _isLower(next)))) {
      words.push(current.toLowerCase())
      current = ch
    } else {
      current += ch
    }
  }
  if (current) {
    words.push(current.toLowerCase())
  }
  return words
}

function _findInfraTerm(name) {
  const words = _splitIdentifierWords(name)
  for (const word of words) {
    if (INFRA_WORDS.has(word)) {
      return word
    }
  }
  for (let i = 0; i + 1 < words.length; i += 1) {
    const phrase = `${words[i]} ${words[i + 1]}`
    if (INFRA_PHRASES.has(phrase)) {
      return phrase
    }
  }
  return null
}

function _collectExportedNames(body) {
  const entries = []
  for (const stmt of body) {
    if (stmt.type === 'ExportDefaultDeclaration') {
      const decl = stmt.declaration
      if (decl && decl.id && decl.id.type === 'Identifier') {
        entries.push({ name: decl.id.name, node: decl.id })
      }
      continue
    }
    if (stmt.type !== 'ExportNamedDeclaration' || stmt.source) {
      continue
    }
    if (stmt.declaration) {
      const decl = stmt.declaration
      if (decl.type === 'VariableDeclaration') {
        for (const item of decl.declarations) {
          if (item.id.type === 'Identifier') {
            entries.push({ name: item.id.name, node: item.id })
          }
        }
      } else if (decl.id && decl.id.type === 'Identifier') {
        entries.push({ name: decl.id.name, node: decl.id })
      }
      continue
    }
    for (const spec of stmt.specifiers || []) {
      if (spec.exported && spec.exported.type === 'Identifier') {
        entries.push({ name: spec.exported.name, node: spec.exported })
      }
    }
  }
  return entries
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: '禁止 domain/ 导出符号中混入缓存、存储、会话、协议、SQL 等基础设施词根',
    },
    schema: [],
    messages: {
      infraTermInExport:
        'domain/ 导出符号「{{name}}」包含基础设施语义「{{term}}」，请移出 domain/ 并归入 infrastructure/、gateway/ 或 api/。',
    },
  },
  create(context) {
    if (!context.filename || context.filename === '<input>' || context.filename === '<text>') {
      return {}
    }
    const currentRel = _toPosix(path.relative(context.cwd, context.filename))
    if (!_isDomainFile(currentRel) || currentRel.endsWith('.d.ts')) {
      return {}
    }

    return {
      Program(node) {
        for (const entry of _collectExportedNames(node.body)) {
          const term = _findInfraTerm(entry.name)
          if (term) {
            context.report({
              node: entry.node,
              messageId: 'infraTermInExport',
              data: { name: entry.name, term },
            })
          }
        }
      },
    }
  },
}
