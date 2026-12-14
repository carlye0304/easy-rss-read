'use strict'

/**
 * 汇总注册 easy-rss/* 自定义 ESLint 插件规则（完整迁移自 carlye0304/careera 并适配 React Web + Node SQLite Monorepo）：
 * common/：前后端与共享包通用的短命名、文件/复杂度限制、类型安全与整洁规范；
 * comments/：拒绝废话与晦涩黑话的中文简洁注释规范；
 * layer-boundary/ & web/：前端 apps/web 分层边界、组件纯度与领域零宿主依赖约束；
 * shared-pkg/：共享包 packages/shared 零宿主/零反向依赖约束；
 * server/：后端 apps/server DDD 分层边界、无环依赖、SQLite/环境变量单一出口与入参安全门禁。
 */

const strictEslintDisable = require('../eslint-rules/common/strict-eslint-disable')

const easyRssPlugin = {
  meta: {
    name: 'eslint-plugin-easy-rss',
    version: '1.0.0',
  },
  processors: {
    'strict-disable': strictEslintDisable.strictDisableProcessor,
  },
  rules: {
    // 通用规则（common/）
    'domain-no-infra-leak': require('../eslint-rules/common/domain-no-infra-leak'),
    'domain-no-system-clock': require('../eslint-rules/common/domain-no-system-clock'),
    'export-public-types': require('../eslint-rules/common/export-public-types'),
    'internal-underscore': require('../eslint-rules/common/internal-underscore'),
    'max-callback-depth': require('../eslint-rules/common/max-callback-depth'),
    'max-condition-depth': require('../eslint-rules/common/max-condition-depth'),
    'max-files-per-dir': require('../eslint-rules/common/max-files-per-dir'),
    'name-limit': require('../eslint-rules/common/name-limit'),
    'no-deep-relative-import': require('../eslint-rules/common/no-deep-relative-import'),
    'no-enum-branch-cascade': require('../eslint-rules/common/no-enum-branch-cascade'),
    'no-handrolled-format-check': require('../eslint-rules/common/no-handrolled-format-check'),
    'no-inline-string-union': require('../eslint-rules/common/no-inline-string-union'),
    'no-line-packing': require('../eslint-rules/common/no-line-packing'),
    'no-magic-values': require('../eslint-rules/common/no-magic-values'),
    'no-mid-file-import': require('../eslint-rules/common/no-mid-file-import'),
    'no-promise-executor-try-catch': require('../eslint-rules/common/no-promise-executor-try-catch'),
    'no-recursive-json-type': require('../eslint-rules/common/no-recursive-json-type'),
    'no-runtime-typeof': require('../eslint-rules/common/no-runtime-typeof'),
    'no-unknown-public-api': require('../eslint-rules/common/no-unknown-public-api'),
    'plain-naming': require('../eslint-rules/common/plain-naming'),
    'prefer-early-return': require('../eslint-rules/common/prefer-early-return'),
    'prop-name-limit': require('../eslint-rules/common/prop-name-limit'),
    'return-shape': require('../eslint-rules/common/return-shape'),
    'strict-eslint-disable': strictEslintDisable,

    // 注释规则（comments/）
    'no-filler-comments': require('../eslint-rules/comments/no-filler'),
    'plain-chinese-comments': require('../eslint-rules/comments/plain-chinese'),

    // 前端分层与组件规则（layer-boundary/ & web/）
    'component-no-api-call': require('../eslint-rules/web/component-no-api-call'),
    'domain-boundary': require('../eslint-rules/web/domain-boundary'),
    'exports-first': require('../eslint-rules/web/exports-first'),
    'layer-boundary': require('../eslint-rules/layer-boundary'),
    'max-imports': require('../eslint-rules/web/max-imports'),
    'no-instructional-copy': require('../eslint-rules/web/no-instructional-copy'),
    'store-boundary': require('../eslint-rules/web/store-boundary'),

    // 共享契约包边界（shared-pkg/）
    'shared-boundary': require('../eslint-rules/shared-pkg/boundary'),

    // 后端分层、单一出口与领域门禁（server/）
    'server-app-no-cache': require('../eslint-rules/server/app-no-cache'),
    'server-bounded-lru-cache': require('../eslint-rules/server/bounded-lru-cache'),
    'server-bounded-request-schema': require('../eslint-rules/server/bounded-request-schema'),
    'server-db-exit': require('../eslint-rules/server/db-exit'),
    'server-domain-boundary': require('../eslint-rules/server/domain-boundary'),
    'server-domain-no-cycle': require('../eslint-rules/server/domain-no-cycle'),
    'server-domain-no-wire-shape': require('../eslint-rules/server/domain-no-wire-shape'),
    'server-env-exit': require('../eslint-rules/server/env-exit'),
    'server-http-timeout': require('../eslint-rules/server/http-timeout'),
    'server-layer-boundary': require('../eslint-rules/server/layer-boundary'),
    'server-no-class': require('../eslint-rules/server/no-class'),
    'server-no-deps-di': require('../eslint-rules/server/no-deps-di'),
    'server-no-detached-async': require('../eslint-rules/server/no-detached-async'),
    'server-no-domain-barrel': require('../eslint-rules/server/no-domain-barrel'),
    'server-no-dto-function': require('../eslint-rules/server/no-dto-function'),
    'server-no-identity-mapper': require('../eslint-rules/server/no-identity-mapper'),
    'server-no-logger-di': require('../eslint-rules/server/no-logger-di'),
    'server-no-raw-zod-enum': require('../eslint-rules/server/no-raw-zod-enum'),
    'server-no-store-port-interface': require('../eslint-rules/server/no-store-port-interface'),
    'server-no-thin-wrapper': require('../eslint-rules/server/no-thin-wrapper'),
    'server-strict-request-schema': require('../eslint-rules/server/strict-request-schema'),
    'server-types-boundary': require('../eslint-rules/server/types-boundary'),
  },
}

module.exports = { easyRssPlugin }
