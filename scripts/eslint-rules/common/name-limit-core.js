'use strict'

/**
 * 命名长度检查的共享词数/字数统计与 AST 工具，供 careera/name-limit 与 careera/prop-name-limit 共用。
 */

const MAX_WORDS = 3
const MAX_CHARS = 15
const SEPARATORS = new Set(['_', '$', '-', ' '])
const TS_WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
])

const NAME_LIMIT_MESSAGES = {
  tooManyWords: '名称「{{name}}」有 {{words}} 个单词，最多允许 {{maxWords}} 个。',
  tooLong: '名称「{{name}}」有 {{length}} 个字符，最多允许 {{maxChars}} 个。',
  both: '名称「{{name}}」有 {{words}} 个单词、{{length}} 个字符，最多允许 {{maxWords}} 个单词、{{maxChars}} 个字符。',
}

function charKind(char) {
  if (!char || SEPARATORS.has(char)) return 'separator'
  if (char >= '0' && char <= '9') return 'digit'
  if (char === char.toUpperCase() && char !== char.toLowerCase()) return 'upper'
  if (char === char.toLowerCase() && char !== char.toUpperCase()) return 'lower'
  return 'other'
}

function countWords(chars) {
  const kinds = chars.map(charKind)
  let count = 0
  let previous = 'separator'
  for (const [index, current] of kinds.entries()) {
    // 连续大写按缩写算一词，后面接小写时把最后一个大写字母留给下一词（HTTPServer）。
    const camelBoundary = current === 'upper' && (
      previous === 'lower' || previous === 'digit'
      || (previous === 'upper' && kinds[index + 1] === 'lower')
    )
    if (current !== 'separator' && (previous === 'separator' || camelBoundary)) count += 1
    previous = current
  }
  return count
}

function unwrap(node) {
  while (node && TS_WRAPPERS.has(node.type)) node = node.expression
  return node
}

function isFunction(node) {
  return node?.type === 'FunctionExpression' || node?.type === 'ArrowFunctionExpression'
}

function findBinding(node, source) {
  for (let scope = source.getScope(node); scope; scope = scope.upper) {
    const binding = scope.set.get(node.name)
    if (binding) return binding
  }
  return null
}

function isLocalMethod(node, source) {
  const value = unwrap(node)
  if (isFunction(value)) return true
  if (value.type !== 'Identifier') return false
  const binding = findBinding(value, source)
  return Boolean(binding?.defs.some((def) => (
    def.type === 'FunctionName'
    || (def.type === 'Variable' && def.node.type === 'VariableDeclarator' && isFunction(unwrap(def.node.init)))
  )))
}

function readName(node, computed) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked
  }
  if (!computed && (node.type === 'Identifier' || node.type === 'PrivateIdentifier')) {
    return node.name
  }
  return null
}

function isCjsName(node, name, source) {
  return node.type === 'Identifier' && node.name === name && !findBinding(node, source)?.defs.length
}

function isModuleExports(node, source) {
  return node.type === 'MemberExpression'
    && isCjsName(node.object, 'module', source)
    && readName(node.property, node.computed) === 'exports'
}

function isExports(node, source) {
  return isCjsName(node, 'exports', source) || isModuleExports(node, source)
}

function measureNameLimit(name) {
  const chars = Array.from(name)
  const words = countWords(chars)
  const tooLong = chars.length > MAX_CHARS
  const tooManyWords = words > MAX_WORDS
  if (!tooLong && !tooManyWords) return null
  const messageId = tooLong && tooManyWords ? 'both' : tooLong ? 'tooLong' : 'tooManyWords'
  return {
    messageId,
    data: { name, words, length: chars.length, maxWords: MAX_WORDS, maxChars: MAX_CHARS },
  }
}

module.exports = {
  MAX_CHARS,
  MAX_WORDS,
  NAME_LIMIT_MESSAGES,
  countWords,
  findBinding,
  isExports,
  isFunction,
  isLocalMethod,
  isModuleExports,
  measureNameLimit,
  readName,
  unwrap,
}
