'use strict'

/**
 * 约束 pages/ 下的 TS 模块按“报纸倒金字塔”顺序编写：
 * 所有公开导出的函数（export function）必须写在私有辅助函数（function _xxx）前面，
 * 让读者打开文件第一眼就能看到主流程入口，关心细节再往下翻。
 */

module.exports = {
  meta: {
    type: 'layout',
    docs: {
      description: 'Require exported functions to appear before private helper functions in pages/**/*.ts',
    },
    schema: [],
    messages: {
      exportAfterPrivate:
        '公开函数「{{name}}」写在了私有函数「{{prev}}」之后；请把公开主流程放到文件上方、私有细节沉到底部，方便自上而下阅读。',
    },
  },

  create(context) {
    return {
      Program(node) {
        let firstPrivateName = null
        for (const stmt of node.body) {
          if (stmt.type === 'FunctionDeclaration' && stmt.id && stmt.id.name.startsWith('_')) {
            if (!firstPrivateName) {
              firstPrivateName = stmt.id.name
            }
            continue
          }
          if (
            stmt.type === 'ExportNamedDeclaration'
            && stmt.declaration
            && stmt.declaration.type === 'FunctionDeclaration'
            && stmt.declaration.id
            && firstPrivateName
          ) {
            context.report({
              node: stmt.declaration.id,
              messageId: 'exportAfterPrivate',
              data: {
                name: stmt.declaration.id.name,
                prev: firstPrivateName,
              },
            })
          }
        }
      },
    }
  },
}
