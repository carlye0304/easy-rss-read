'use strict'

/**
 * 全仓 ESLint 9 Flat Config 根入口：
 * 组合公共忽略清单、工程脚本规则，以及 packages/shared、apps/web、apps/server 三大分层配置模块。
 */

const tsPlugin = require('@typescript-eslint/eslint-plugin')
const tsParser = require('@typescript-eslint/parser')
const unicorn = require('eslint-plugin-unicorn')
const { easyRssPlugin } = require('./scripts/eslint-config/plugin')
const { createServerConfigs } = require('./scripts/eslint-config/server')
const { BASE_STRICT_SYNTAX, createSharedConfigs } = require('./scripts/eslint-config/shared')
const { createWebConfigs } = require('./scripts/eslint-config/web')

module.exports = [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'docs/**',
      'prototypes/**',
    ],
  },
  {
    files: ['scripts/**/*.js', 'eslint.config.js', 'knip.config.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
    },
    plugins: {
      'easy-rss': easyRssPlugin,
    },
    rules: {
      'easy-rss/no-deep-relative-import': 'error',
    },
  },
  {
    files: ['playwright.config.ts', 'e2e/**/*.ts'],
    ignores: ['**/*.d.ts'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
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
  ...createSharedConfigs({
    easyRssPlugin,
    tsPlugin,
    tsParser,
    unicorn,
    rootDir: __dirname,
  }),
  ...createWebConfigs({
    easyRssPlugin,
    tsPlugin,
    tsParser,
    unicorn,
    rootDir: __dirname,
  }),
  ...createServerConfigs({
    easyRssPlugin,
    tsPlugin,
    tsParser,
    unicorn,
    rootDir: __dirname,
  }),
]
