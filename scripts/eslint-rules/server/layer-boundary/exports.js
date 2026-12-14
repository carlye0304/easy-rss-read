'use strict'

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const FILE_CACHE = new Map()

function _stripExt(filePath) {
  if (filePath.endsWith('.ts') || filePath.endsWith('.js')) {
    return filePath.slice(0, -3)
  }
  return filePath
}

function _resolveModuleAbs(fromFile, cwd, spec) {
  let base = null
  if (spec.startsWith('@/')) {
    base = path.join(cwd, 'apps', 'server', 'src', spec.slice(2))
  } else if (spec.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), spec)
  } else {
    return null
  }
  const stripped = _stripExt(base)
  const candidates = [
    `${stripped}.ts`,
    `${stripped}.js`,
    path.join(stripped, 'index.ts'),
    path.join(stripped, 'index.js'),
    base,
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

function _unwrapTs(node) {
  let cur = node
  while (
    cur
    && (ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur) || ts.isParenthesizedExpression(cur))
  ) {
    cur = cur.expression
  }
  return cur
}

function _isFunctionExpr(node) {
  const expr = _unwrapTs(node)
  return Boolean(expr && (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)))
}

function _hasExportModifier(node) {
  return Boolean(
    node.modifiers && node.modifiers.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword),
  )
}

function _hasDefaultModifier(node) {
  return Boolean(
    node.modifiers && node.modifiers.some((mod) => mod.kind === ts.SyntaxKind.DefaultKeyword),
  )
}

function _collectExports(absFile, cwd, visited) {
  if (!absFile || visited.has(absFile) || !fs.existsSync(absFile)) {
    return new Set()
  }
  let stat
  try {
    stat = fs.statSync(absFile)
    if (!stat.isFile()) {
      return new Set()
    }
  } catch {
    return new Set()
  }

  const cached = FILE_CACHE.get(absFile)
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.fns
  }

  visited.add(absFile)
  const text = fs.readFileSync(absFile, 'utf8')
  const sf = ts.createSourceFile(absFile, text, ts.ScriptTarget.Latest, true)
  const localFns = new Set()
  const exportedFns = new Set()

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt)) {
      if (stmt.name) {
        localFns.add(stmt.name.text)
      }
      if (_hasExportModifier(stmt)) {
        if (_hasDefaultModifier(stmt)) {
          exportedFns.add('default')
        } else if (stmt.name) {
          exportedFns.add(stmt.name.text)
        }
      }
      continue
    }

    if (ts.isVariableStatement(stmt)) {
      const isExp = _hasExportModifier(stmt)
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) {
          continue
        }
        if (_isFunctionExpr(decl.initializer)) {
          localFns.add(decl.name.text)
          if (isExp) {
            exportedFns.add(decl.name.text)
          }
        }
      }
      continue
    }

    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      const expr = _unwrapTs(stmt.expression)
      if (_isFunctionExpr(expr) || (expr && ts.isIdentifier(expr) && localFns.has(expr.text))) {
        exportedFns.add('default')
      }
    }
  }

  for (const stmt of sf.statements) {
    if (!ts.isExportDeclaration(stmt) || stmt.isTypeOnly) {
      continue
    }
    const spec = stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)
      ? stmt.moduleSpecifier.text
      : null

    if (!spec) {
      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          if (el.isTypeOnly) {
            continue
          }
          const localName = (el.propertyName || el.name).text
          if (localFns.has(localName)) {
            exportedFns.add(el.name.text)
          }
        }
      }
      continue
    }

    const targetAbs = _resolveModuleAbs(absFile, cwd, spec)
    if (!targetAbs) {
      continue
    }
    const targetFns = _collectExports(targetAbs, cwd, visited)
    if (!stmt.exportClause) {
      for (const fnName of targetFns) {
        exportedFns.add(fnName)
      }
    } else if (ts.isNamedExports(stmt.exportClause)) {
      for (const el of stmt.exportClause.elements) {
        if (el.isTypeOnly) {
          continue
        }
        const origName = (el.propertyName || el.name).text
        if (targetFns.has(origName)) {
          exportedFns.add(el.name.text)
        }
      }
    }
  }

  FILE_CACHE.set(absFile, { mtimeMs: stat.mtimeMs, fns: exportedFns })
  return exportedFns
}

function getExportedFunctions(absFile, cwd) {
  return _collectExports(absFile, cwd, new Set())
}

module.exports = {
  getExportedFunctions,
}
