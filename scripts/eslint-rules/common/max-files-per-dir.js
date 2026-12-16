'use strict'

const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_MAX_FILES = 10

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Limit the direct file count in each directory',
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
      tooManyFiles: '目录 "{{dir}}" 包含 {{count}} 个文件，超过上限 {{max}} 个。',
    },
  },

  create(context) {
    const max = context.options[0]?.max ?? DEFAULT_MAX_FILES
    return {
      Program(node) {
        const filename = context.filename
        if (!filename || filename === '<input>' || filename === '<text>') return
        const dir = path.dirname(filename)
        let entries
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true })
        } catch {
          return
        }
        const files = entries
          .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
          .map((entry) => entry.name)
          .sort()
        if (files.length <= max) return

        const scriptFiles = files.filter((name) => (
          (name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.tsx') || name.endsWith('.jsx'))
          && !name.endsWith('.d.ts')
        ))
        if (scriptFiles[0] && path.basename(filename) !== scriptFiles[0]) return

        const relDir = path.relative(context.cwd, dir) || '.'
        context.report({
          node,
          messageId: 'tooManyFiles',
          data: {
            dir: relDir,
            count: String(files.length),
            max: String(max),
          },
        })
      },
    }
  },
}
