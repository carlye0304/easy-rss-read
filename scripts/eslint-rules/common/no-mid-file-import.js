'use strict'

/**
 * 禁止在模块中部编写 ES import 声明：
 * 所有 ImportDeclaration 必须集中在文件顶部（仅允许前置指令序言如 'use strict'），
 * 避免依赖声明散落在类型、常量或导出语句之间，破坏自上而下的阅读顺序。
 */

const MESSAGES = Object.freeze({
  midFileImport:
    '禁止在文件非导入语句之后编写 import 声明；请将所有 import 统一放在文件顶部。',
})

function _isDirectivePrologue(stmt) {
  return stmt.type === 'ExpressionStatement' && typeof stmt.directive === 'string'
}

module.exports = {
  meta: {
    type: 'layout',
    docs: {
      description: 'Require all ES import declarations to appear at the top of the module before non-import statements',
    },
    schema: [],
    messages: MESSAGES,
  },

  create(context) {
    return {
      Program(node) {
        let seenNonImport = false
        for (const stmt of node.body) {
          if (stmt.type === 'ImportDeclaration') {
            if (seenNonImport) {
              context.report({
                node: stmt,
                messageId: 'midFileImport',
              })
            }
            continue
          }
          if (!seenNonImport && _isDirectivePrologue(stmt)) {
            continue
          }
          seenNonImport = true
        }
      },
    }
  },
}
