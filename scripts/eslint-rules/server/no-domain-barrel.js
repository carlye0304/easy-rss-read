'use strict'

const path = require('node:path')

/**
 * 禁止在 apps/server/src/domains/<domain>/ 根目录创建跨层汇总桶文件 index.{js,ts}：
 * 各业务域必须按 domain/、application/、infrastructure/ 显式分层引用。
 */

const DOMAINS_PREFIX = 'apps/server/src/domains/'
const BARREL_NAMES = new Set(['index.ts', 'index.js'])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _isDomainBarrelFile(rel) {
  if (!rel.startsWith(DOMAINS_PREFIX)) return false
  const parts = rel.slice(DOMAINS_PREFIX.length).split('/')
  return parts.length === 2 && BARREL_NAMES.has(parts[1])
}

function _isDomainBarrelRest(rest) {
  const parts = rest.split('/').filter(Boolean)
  if (parts.length === 1) return true
  return parts.length === 2 && (parts[1] === 'index' || BARREL_NAMES.has(parts[1]))
}

function _isDomainBarrelImport(spec, filename, cwd, isRealFile) {
  if (typeof spec !== 'string') return false
  const normalized = spec.split('\\').join('/')
  if (normalized.startsWith('.') && isRealFile) {
    const resolved = _toPosix(path.relative(cwd, path.resolve(path.dirname(filename), normalized)))
    if (!resolved.startsWith(DOMAINS_PREFIX)) return false
    return _isDomainBarrelRest(resolved.slice(DOMAINS_PREFIX.length))
  }
  const marker = '/domains/'
  const idx = normalized.indexOf(marker)
  if (idx < 0) return false
  return _isDomainBarrelRest(normalized.slice(idx + marker.length))
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow cross-layer barrel index.{js,ts} files at apps/server/src/domains/<domain>/',
    },
    schema: [],
    messages: {
      noDomainBarrel:
        '禁止在 domains/<domain>/ 根目录创建跨层汇总文件 index.{js,ts}，请直接按 domain/、application/、infrastructure/ 显式路径导入。',
      noDomainBarrelImport:
        '禁止从 domains/<domain>/ 根桶文件导入符号，请直接引用具体的 domain/、application/ 或 infrastructure/ 模块路径。',
    },
  },

  create(context) {
    const filename = context.filename
    const isRealFile = Boolean(filename && filename !== '<input>' && filename !== '<text>')
    const rel = isRealFile ? _toPosix(path.relative(context.cwd, filename)) : ''
    const isBarrel = _isDomainBarrelFile(rel)

    function _checkSource(sourceNode) {
      if (sourceNode && _isDomainBarrelImport(sourceNode.value, filename, context.cwd, isRealFile)) {
        context.report({ node: sourceNode, messageId: 'noDomainBarrelImport' })
      }
    }

    return {
      Program(node) {
        if (isBarrel) {
          context.report({ node, messageId: 'noDomainBarrel' })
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
    }
  },
}
