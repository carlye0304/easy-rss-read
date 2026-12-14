'use strict'

/**
 * 限制页面模块单文件依赖的外部模块数量（按唯一 import 路径去重计数，默认上限 12 个），
 * 防止页面入口顶部堆满二十多条 import、耦合过多业务域而难以阅读。
 */

const DEFAULT_MAX_IMPORTS = 12

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Limit the number of distinct imported modules in a single page/component file',
    },
    schema: [
      {
        type: 'object',
        properties: {
          max: { type: 'integer', minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      tooManyImports:
        '当前文件依赖了 {{count}} 个不同模块（上限 {{max}} 个），耦合过重；请将独立业务流程拆到 flow/ 或收口冗余依赖。',
    },
  },

  create(context) {
    const opts = context.options[0] || {}
    const max = opts.max ?? DEFAULT_MAX_IMPORTS

    return {
      Program(node) {
        const specs = new Set()
        let lastImport = null
        for (const stmt of node.body) {
          if (stmt.type === 'ImportDeclaration' && stmt.source && typeof stmt.source.value === 'string') {
            specs.add(stmt.source.value)
            lastImport = stmt
          }
        }
        if (specs.size > max && lastImport) {
          context.report({
            node: lastImport,
            messageId: 'tooManyImports',
            data: { count: String(specs.size), max: String(max) },
          })
        }
      },
    }
  },
}
