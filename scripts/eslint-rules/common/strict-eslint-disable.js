'use strict'

/**
 * 约束全仓 eslint-disable 指令注释的使用边界：
 * 禁止不指定规则名的全量禁用；所有 eslint-disable 必须通过「-- 原因」写明豁免理由；
 * 严禁禁用短命名、文件限制、层级边界、数据库/环境变量单一出口等红线规则；
 * 配套导出 strictDisableProcessor，使本规则自身无法被 eslint-disable 屏蔽。
 */

const RULE_ID = 'easy-rss/strict-eslint-disable'

const DIRECTIVE_PREFIXES = [
  'eslint-disable-next-line',
  'eslint-disable-line',
  'eslint-disable',
]

const FORBIDDEN_DISABLE_RULES = new Set([
  RULE_ID,
  'easy-rss/max-files-per-dir',
  'easy-rss/name-limit',
  'easy-rss/prop-name-limit',
  'easy-rss/plain-naming',
  'easy-rss/no-deep-relative-import',
  'easy-rss/no-mid-file-import',
  'easy-rss/no-recursive-json-type',
  'easy-rss/layer-boundary',
  'easy-rss/domain-boundary',
  'easy-rss/store-boundary',
  'easy-rss/component-no-api-call',
  'easy-rss/no-instructional-copy',
  'easy-rss/shared-boundary',
  'easy-rss/domain-no-infra-leak',
  'easy-rss/domain-no-system-clock',
  'easy-rss/server-layer-boundary',
  'easy-rss/server-domain-boundary',
  'easy-rss/server-domain-no-cycle',
  'easy-rss/server-domain-no-wire-shape',
  'easy-rss/server-app-no-cache',
  'easy-rss/server-bounded-request-schema',
  'easy-rss/server-strict-request-schema',
  'easy-rss/server-db-exit',
  'easy-rss/server-env-exit',
  'easy-rss/server-http-timeout',
  'easy-rss/server-no-class',
  'easy-rss/server-no-deps-di',
  'easy-rss/server-no-detached-async',
  'easy-rss/server-no-domain-barrel',
  'easy-rss/server-no-dto-function',
  'easy-rss/server-no-logger-di',
  'easy-rss/server-no-raw-zod-enum',
  'easy-rss/server-no-store-port-interface',
  'easy-rss/server-no-thin-wrapper',
  'easy-rss/server-types-boundary',
  'max-lines',
  'max-lines-per-function',
  'max-params',
  'complexity',
  'no-console',
])

const SEPARATORS = new Set([' ', '\t', '\n', '\r', ','])

const MESSAGES = Object.freeze({
  blanketDisable:
    '禁止使用不指定规则名的全量「{{directive}}」；请明确列出需要豁免的具体规则名，并补充「-- 原因」。',
  missingReason:
    '使用「{{directive}}」必须通过「-- 具体原因」说明豁免理由，禁止静默禁用规则。',
  forbiddenRule:
    '红线规则「{{rule}}」禁止通过 eslint-disable 绕过，请按规范修复代码而非禁用检查。',
})

function _matchDirective(text) {
  const trimmed = text.trim()
  for (const prefix of DIRECTIVE_PREFIXES) {
    if (trimmed === prefix) {
      return { directive: prefix, rest: '' }
    }
    if (trimmed.startsWith(prefix)) {
      const next = trimmed[prefix.length]
      if (next === ' ' || next === '\t' || next === '\n' || next === '\r') {
        return { directive: prefix, rest: trimmed.slice(prefix.length) }
      }
    }
  }
  return null
}

function _splitRuleNames(raw) {
  const names = []
  let current = ''
  for (const ch of raw) {
    if (SEPARATORS.has(ch)) {
      if (current) {
        names.push(current)
        current = ''
      }
      continue
    }
    current += ch
  }
  if (current) {
    names.push(current)
  }
  return names
}

function _inspectComment(comment) {
  const matched = _matchDirective(comment.value)
  if (!matched) {
    return []
  }
  const { directive, rest } = matched
  const dashIndex = rest.indexOf('--')
  const rulesPart = (dashIndex === -1 ? rest : rest.slice(0, dashIndex)).trim()
  const reason = dashIndex === -1 ? '' : rest.slice(dashIndex + 2).trim()
  const rules = _splitRuleNames(rulesPart)

  if (rules.length === 0) {
    return [{ loc: comment.loc, messageId: 'blanketDisable', data: { directive } }]
  }

  const findings = []
  for (const rule of rules) {
    if (FORBIDDEN_DISABLE_RULES.has(rule)) {
      findings.push({ loc: comment.loc, messageId: 'forbiddenRule', data: { rule } })
    }
  }

  if (findings.length === 0 && !reason) {
    findings.push({ loc: comment.loc, messageId: 'missingReason', data: { directive } })
  }
  return findings
}

const strictDisableProcessor = {
  meta: {
    name: 'easy-rss/strict-disable',
    version: '1.0.0',
  },
  preprocess(text) {
    return [text]
  },
  postprocess(messageLists) {
    const base = messageLists[0] || []
    return base.map((msg) => {
      if (msg.ruleId !== RULE_ID || !msg.suppressions) {
        return msg
      }
      const { suppressions: _suppressed, ...rest } = msg
      return rest
    })
  },
  supportsAutofix: true,
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require explicit rule names and -- reasons on eslint-disable directives and disallow disabling redline rules',
    },
    schema: [],
    messages: MESSAGES,
  },

  create(context) {
    const source = context.sourceCode
    return {
      Program() {
        for (const comment of source.getAllComments()) {
          for (const item of _inspectComment(comment)) {
            context.report({
              loc: item.loc,
              messageId: item.messageId,
              data: item.data,
            })
          }
        }
      },
    }
  },

  strictDisableProcessor,
}
