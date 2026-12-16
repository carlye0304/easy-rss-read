'use strict'

/**
 * 后端（apps/server/src 与配置文件、单测）ESLint Flat Config 配置块。
 */

const { BASE_STRICT_SYNTAX, buildCommonRules } = require('./shared')

function createServerConfigs({ easyRssPlugin, tsPlugin, tsParser, unicorn, rootDir }) {
  return [
    {
      files: ['apps/server/src/**/*.ts'],
      ignores: ['**/*.d.ts'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
        parserOptions: {
          project: './apps/server/tsconfig.eslint.json',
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
        ...buildCommonRules({ checkInternalUnknown: true }),
        'unicorn/prefer-node-protocol': 'error',
        'easy-rss/server-layer-boundary': 'error',
        'easy-rss/server-bounded-lru-cache': 'error',
        'easy-rss/server-db-exit': 'error',
        'easy-rss/server-env-exit': 'error',
        'easy-rss/server-http-timeout': 'error',
        'easy-rss/server-no-class': 'error',
        'easy-rss/server-no-deps-di': 'error',
        'easy-rss/server-no-domain-barrel': 'error',
        'easy-rss/server-no-identity-mapper': 'error',
        'easy-rss/server-no-logger-di': 'error',
        'easy-rss/server-no-raw-zod-enum': 'error',
        'easy-rss/server-no-thin-wrapper': 'error',
      },
    },
    {
      files: [
        'apps/server/src/domains/*/domain/**/*.ts',
        'apps/server/src/domains/*/application/**/*.ts',
        'apps/server/src/flows/**/*.ts',
      ],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/server-domain-no-wire-shape': 'error',
      },
    },
    {
      files: ['apps/server/src/domains/*/domain/**/*.ts'],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        complexity: ['error', { max: 8, variant: 'classic' }],
        'easy-rss/domain-no-system-clock': 'error',
        'easy-rss/domain-no-infra-leak': 'error',
        'easy-rss/server-domain-boundary': 'error',
        'easy-rss/server-no-dto-function': 'error',
      },
    },
    {
      files: [
        'apps/server/src/domains/*/application/**/*.ts',
        'apps/server/src/flows/**/*.ts',
      ],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/server-app-no-cache': 'error',
        'easy-rss/server-no-dto-function': 'error',
        'easy-rss/server-no-store-port-interface': 'error',
      },
    },
    {
      files: [
        'apps/server/src/domains/**/*.ts',
        'apps/server/src/flows/**/*.ts',
        'apps/server/src/routes/**/*.ts',
        'apps/server/src/gateway/**/*.ts',
      ],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/server-no-detached-async': 'error',
      },
    },
    {
      files: ['apps/server/src/routes/**/*.ts'],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/server-app-no-cache': 'error',
        'easy-rss/server-bounded-request-schema': 'error',
        'easy-rss/server-strict-request-schema': 'error',
      },
    },
    {
      files: ['apps/server/src/config/**/*.ts'],
      ignores: ['**/*.d.ts'],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/server-bounded-request-schema': 'error',
      },
    },
    {
      // 异常与日志收窄边界允许入参接收 catch(unknown)，严禁返回值泄漏 unknown。
      files: [
        'apps/server/src/infra/errors.ts',
        'apps/server/src/infra/logger.ts',
      ],
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/no-unknown-public-api': ['error', { mode: 'return-only' }],
      },
    },
    {
      files: ['apps/server/src/types/**/*.{js,ts}'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
      },
      plugins: {
        'easy-rss': easyRssPlugin,
      },
      processor: easyRssPlugin.processors['strict-disable'],
      rules: {
        'easy-rss/strict-eslint-disable': 'error',
        'easy-rss/server-types-boundary': 'error',
        'no-restricted-syntax': [
          'error',
          {
            selector: 'TSAnyKeyword',
            message: 'src/types/*.d.ts 禁止使用 any，请编写明确类型声明。',
          },
          {
            selector: 'TSUnknownKeyword',
            message: 'src/types/*.d.ts 禁止使用 unknown，请补充具体类型声明。',
          },
        ],
      },
    },
    {
      files: [
        'apps/server/test/**/*.ts',
        'apps/server/vitest.config.ts',
        'apps/server/tsup.config.ts',
      ],
      ignores: ['**/*.d.ts'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
        parserOptions: {
          project: './apps/server/tsconfig.eslint.json',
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

module.exports = { createServerConfigs }
