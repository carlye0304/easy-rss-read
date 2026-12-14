'use strict'

/**
 * 后端第三方包声明补丁目录（server-node/src/types/）边界门禁（永久零基线，禁止 eslint-disable 绕过）：
 * 1. mustBeDts：仅允许存放 .d.ts 类型声明补丁，禁止放可执行 .ts/.js 源码；
 * 2. noDeclareGlobal：禁止 declare global 污染全局命名空间；
 * 3. noInternalModuleDecl：declare module 只允许声明第三方 npm 包或 Node 内置模块，禁止声明 @/、./、../ 等项目内部路径；
 * 4. noRuntimeCodeInTypes：禁止在类型补丁文件中编写非 declare 的运行时语句或值导入，保持零构建产物。
 */

const path = require('path')

const ALLOWED_TOP_LEVEL_TYPES = new Set([
  'TSModuleDeclaration',
  'TSInterfaceDeclaration',
  'TSTypeAliasDeclaration',
  'TSDeclareFunction',
  'TSEnumDeclaration',
])

function _toRelPosix(cwd, filename) {
  const rel = path.isAbsolute(filename) ? path.relative(cwd, filename) : filename
  return rel.split(path.sep).join('/')
}

function _isInternalModuleName(name) {
  return name.startsWith('@/')
    || name.startsWith('./')
    || name.startsWith('../')
    || name.startsWith('/')
}

function _isAmbientOrTypeStmt(stmt) {
  if (!stmt) {
    return true
  }
  if (stmt.type === 'ImportDeclaration') {
    return stmt.importKind === 'type'
  }
  if (stmt.type === 'ExportNamedDeclaration') {
    if (stmt.exportKind === 'type') {
      return true
    }
    if (stmt.declaration) {
      return _isAmbientOrTypeStmt(stmt.declaration)
    }
    return false
  }
  if (stmt.type === 'ExportAllDeclaration') {
    return stmt.exportKind === 'type'
  }
  if (stmt.type === 'TSExportAssignment') {
    return true
  }
  if (ALLOWED_TOP_LEVEL_TYPES.has(stmt.type)) {
    return true
  }
  return Boolean(stmt.declare)
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Restrict server-node/src/types/ strictly to ambient .d.ts declarations for external packages without global augmentation or internal module paths',
    },
    schema: [],
    messages: {
      mustBeDts:
        'server-node/src/types/ 仅用于存放第三方包或 Node 内部钩子的 .d.ts 最小声明补丁，禁止存放「{{file}}」，业务代码与模型请归入对应业务域。',
      noDeclareGlobal:
        '禁止在 src/types/*.d.ts 中使用 declare global 污染全局命名空间，请按具体模块 declare module 精准补齐。',
      noInternalModuleDecl:
        'src/types/*.d.ts 仅允许声明外部 npm 包或 Node 内置模块，禁止声明项目内部路径模块「{{name}}」。',
      noRuntimeCodeInTypes:
        'src/types/*.d.ts 仅允许纯类型声明与 declare 环境声明，禁止编写运行时语句或值导入。',
    },
  },

  create(context) {
    const filename = context.filename
    const isRealFile = Boolean(filename && filename !== '<input>' && filename !== '<text>')
    const rel = isRealFile ? _toRelPosix(context.cwd, filename) : ''

    return {
      Program(node) {
        if (isRealFile && !rel.endsWith('.d.ts')) {
          context.report({
            node,
            messageId: 'mustBeDts',
            data: { file: rel },
          })
          return
        }
        for (const stmt of node.body) {
          if (!_isAmbientOrTypeStmt(stmt)) {
            context.report({ node: stmt, messageId: 'noRuntimeCodeInTypes' })
          }
        }
      },

      TSModuleDeclaration(node) {
        if (node.global === true || (node.id && node.id.type === 'Identifier' && node.id.name === 'global')) {
          context.report({ node, messageId: 'noDeclareGlobal' })
          return
        }
        if (node.id && node.id.type === 'Literal' && typeof node.id.value === 'string') {
          if (_isInternalModuleName(node.id.value)) {
            context.report({
              node: node.id,
              messageId: 'noInternalModuleDecl',
              data: { name: node.id.value },
            })
          }
        }
      },
    }
  },
}
