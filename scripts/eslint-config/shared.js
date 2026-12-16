'use strict'

/**
 * 抽取前后端与共享包共用的核心强约束规则集（全部 error 级、零基线）。
 */

const BASE_STRICT_SYNTAX = [
  'error',
  {
    selector: 'TSAnyKeyword',
    message: '请声明明确业务类型，禁止显式使用 any。',
  },
  {
    selector: 'TSAsExpression[typeAnnotation.type="TSUnknownKeyword"]',
    message: '禁止使用 as unknown 强转绕过类型检查，请在边界用 Zod 校验或收窄类型。',
  },
  {
    selector: 'CallExpression[arguments.length>1] > MemberExpression.callee:matches([computed=false][property.name="then"], [computed=true][property.value="then"])',
    message: '请使用 async/await 或链式 .catch() 处理拒绝，禁止传 .then() 的第二个参数。',
  },
]

function buildCommonRules({ checkInternalUnknown = false } = {}) {
  return {
    'no-console': 'error',
    'no-restricted-syntax': BASE_STRICT_SYNTAX,
    'no-else-return': ['error', { allowElseIf: false }],
    'no-await-in-loop': 'error',
    'no-nested-ternary': 'error',
    'no-async-promise-executor': 'error',
    'no-promise-executor-return': 'error',
    eqeqeq: ['error', 'always'],
    curly: ['error', 'all'],
    complexity: ['error', { max: 10, variant: 'classic' }],
    'max-params': ['error', 5],
    'max-lines': ['error', { max: 300, skipBlankLines: false, skipComments: false }],
    'max-lines-per-function': ['error', { max: 50, skipBlankLines: false, skipComments: false }],

    '@typescript-eslint/no-inferrable-types': 'error',
    '@typescript-eslint/prefer-for-of': 'error',
    '@typescript-eslint/array-type': ['error', { default: 'array', readonly: 'array' }],
    '@typescript-eslint/no-require-imports': 'error',
    '@typescript-eslint/consistent-type-imports': [
      'error',
      { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
    ],
    '@typescript-eslint/no-unnecessary-condition': [
      'error',
      { allowConstantLoopConditions: 'only-allowed-literals' },
    ],
    '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: true }],
    '@typescript-eslint/no-misused-promises': [
      'error',
      {
        checksConditionals: false,
        checksSpreads: false,
        checksVoidReturn: {
          arguments: true,
          attributes: false,
          inheritedMethods: false,
          properties: true,
          returns: false,
          variables: false,
        },
      },
    ],
    '@typescript-eslint/prefer-includes': 'error',

    'unicorn/no-array-for-each': 'error',
    'unicorn/prefer-array-some': 'error',
    'unicorn/prefer-array-flat': 'error',
    'unicorn/prefer-array-flat-map': 'error',
    'unicorn/no-useless-promise-resolve-reject': 'error',
    'unicorn/no-instanceof-array': 'error',
    'unicorn/prefer-date-now': 'error',

    'easy-rss/name-limit': ['error', { forbidBaseline: true }],
    'easy-rss/prop-name-limit': ['error', { forbidBaseline: true }],
    'easy-rss/plain-naming': 'error',
    'easy-rss/max-files-per-dir': ['error', { max: 10 }],
    'easy-rss/max-condition-depth': ['error', 3],
    'easy-rss/max-callback-depth': ['error', 3],
    'easy-rss/no-deep-relative-import': 'error',
    'easy-rss/no-mid-file-import': 'error',
    'easy-rss/no-line-packing': 'error',
    'easy-rss/no-magic-values': 'error',
    'easy-rss/no-inline-string-union': 'error',
    'easy-rss/prefer-early-return': 'error',
    'easy-rss/internal-underscore': 'error',
    'easy-rss/export-public-types': 'error',
    'easy-rss/strict-eslint-disable': 'error',
    'easy-rss/no-filler-comments': 'error',
    'easy-rss/plain-chinese-comments': 'error',
    'easy-rss/no-enum-branch-cascade': 'error',
    'easy-rss/no-handrolled-format-check': 'error',
    'easy-rss/no-promise-executor-try-catch': 'error',
    'easy-rss/no-recursive-json-type': 'error',
    'easy-rss/no-runtime-typeof': 'error',
    'easy-rss/no-unknown-public-api': [
      'error',
      { mode: 'strict', checkInternalFunctions: checkInternalUnknown },
    ],
    'easy-rss/return-shape': 'error',
    'easy-rss/exports-first': 'error',
    'easy-rss/max-imports': ['error', { max: 12 }],
    'easy-rss/server-domain-no-cycle': 'error',
  }
}

function createSharedConfigs({ easyRssPlugin, tsPlugin, tsParser, unicorn, rootDir }) {
  return [
    {
      files: ['packages/shared/src/**/*.ts'],
      ignores: ['**/*.d.ts'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
        parserOptions: {
          project: './packages/shared/tsconfig.eslint.json',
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
        complexity: ['error', { max: 8, variant: 'classic' }],
        'easy-rss/shared-boundary': 'error',
        'easy-rss/domain-no-system-clock': 'error',
        'easy-rss/domain-no-infra-leak': 'error',
        'easy-rss/server-no-raw-zod-enum': 'error',
      },
    },
    {
      files: ['packages/shared/test/**/*.ts'],
      ignores: ['**/*.d.ts'],
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        parser: tsParser,
        parserOptions: {
          project: './packages/shared/tsconfig.eslint.json',
          tsconfigRootDir: rootDir,
        },
      },
      plugins: {
        '@typescript-eslint': tsPlugin,
        'easy-rss': easyRssPlugin,
      },
      rules: {
        'easy-rss/no-deep-relative-import': 'error',
        'easy-rss/strict-eslint-disable': 'error',
      },
    },
  ]
}

module.exports = {
  BASE_STRICT_SYNTAX,
  buildCommonRules,
  createSharedConfigs,
}
