'use strict'

/**
 * 前端（apps/web/src 与配置文件、单测）ESLint Flat Config 配置块。
 */

const { BASE_STRICT_SYNTAX, buildCommonRules } = require('./shared')

function createWebConfigs({ easyRssPlugin, tsPlugin, tsParser, unicorn, rootDir }) {
  return [
    {
      files: ['apps/web/src/**/*.{ts,tsx}'],
      ignores: ['**/*.d.ts'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
        parserOptions: {
          ecmaFeatures: { jsx: true },
          project: './apps/web/tsconfig.eslint.json',
          tsconfigRootDir: rootDir,
        },
      },
      plugins: {
        '@typescript-eslint': tsPlugin,
        'easy-rss': easyRssPlugin,
        unicorn,
      },
      processor: easyRssPlugin.processors['strict-disable'],
      rules: {
        ...buildCommonRules({ checkInternalUnknown: false }),
        'easy-rss/layer-boundary': 'error',
        'easy-rss/no-instructional-copy': 'error',
      },
    },
    {
      files: ['apps/web/src/domain/**/*.ts'],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        complexity: ['error', { max: 8, variant: 'classic' }],
        'easy-rss/domain-boundary': 'error',
        'easy-rss/domain-no-system-clock': 'error',
        'easy-rss/domain-no-infra-leak': 'error',
      },
    },
    {
      files: ['apps/web/src/store/**/*.ts'],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/store-boundary': 'error',
      },
    },
    {
      files: ['apps/web/src/api/**/*.ts'],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        // HTTP 传输边界允许接收 unknown 并用 Zod 收窄，返回值严禁泄漏 unknown。
        'easy-rss/no-unknown-public-api': ['error', { mode: 'return-only' }],
      },
    },
    {
      files: [
        'apps/web/src/components/**/*.{ts,tsx}',
        'apps/web/src/views/**/*.{ts,tsx}',
      ],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/component-no-api-call': 'error',
        'easy-rss/plain-chinese-comments': ['error', { checkPipelineStacking: true }],
      },
    },
    {
      files: [
        'apps/web/test/**/*.{ts,tsx}',
        'apps/web/vite.config.ts',
        'apps/web/vitest.config.ts',
        'apps/web/capacitor.config.ts',
      ],
      ignores: ['**/*.d.ts'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
        parserOptions: {
          ecmaFeatures: { jsx: true },
          project: './apps/web/tsconfig.eslint.json',
          tsconfigRootDir: rootDir,
        },
      },
      plugins: {
        '@typescript-eslint': tsPlugin,
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'no-restricted-syntax': BASE_STRICT_SYNTAX,
        'easy-rss/no-deep-relative-import': 'error',
        'easy-rss/strict-eslint-disable': 'error',
      },
    },
  ]
}

module.exports = { createWebConfigs }
