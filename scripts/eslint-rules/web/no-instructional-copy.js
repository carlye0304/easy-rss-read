'use strict'

/**
 * 工程化守住「零说明文字（Self-Explanatory UI）」产品铁律（对应 docs/interaction-design.md §4.5）：
 * 扫描前端 JSXText、title/placeholder 属性及非无障碍字符串字面量，
 * 一旦出现教用户操作、确认弹窗、空态套话或吐司提示文案立即报错（aria-* 无障碍属性自动豁免）。
 */

const EN_INSTRUCTIONAL_RE = /\b(click|tap|press|drag|swipe|double[- ]?click|try|learn more|get started|welcome|are you sure|successfully|saved!|no \w+ yet|please)\b/i
const ZH_INSTRUCTIONAL_RE = /(点击|轻点|拖动|拖拽|滑动|请|欢迎|成功|确定要|暂无|试试)/

const EXEMPT_JSX_ATTR_NAMES = new Set([
  'className',
  'id',
  'role',
  'type',
  'name',
  'htmlFor',
  'viewBox',
  'd',
  'fill',
  'stroke',
  'strokeLinecap',
  'strokeLinejoin',
  'rel',
  'target',
  'href',
  'src',
])

function _jsxAttrName(attrNode) {
  if (!attrNode || attrNode.type !== 'JSXAttribute' || !attrNode.name) return null
  if (attrNode.name.type === 'JSXIdentifier') return attrNode.name.name
  return null
}

function _isExemptLiteralContext(node) {
  const parent = node.parent
  if (!parent) return false
  if (
    (parent.type === 'ImportDeclaration'
      || parent.type === 'ExportNamedDeclaration'
      || parent.type === 'ExportAllDeclaration'
      || parent.type === 'ImportExpression')
    && parent.source === node
  ) {
    return true
  }
  if (parent.type === 'TSLiteralType') {
    return true
  }
  const attrNode = parent.type === 'JSXAttribute'
    ? parent
    : (parent.type === 'JSXExpressionContainer' && parent.parent?.type === 'JSXAttribute'
      ? parent.parent
      : null)
  if (attrNode) {
    const attrName = _jsxAttrName(attrNode)
    if (!attrName) return false
    if (attrName.startsWith('aria-') || attrName.startsWith('data-')) return true
    if (EXEMPT_JSX_ATTR_NAMES.has(attrName)) return true
  }
  return false
}

function _matchCopy(text) {
  if (!text) return null
  const trimmed = text.trim()
  if (!trimmed) return null
  const enHit = EN_INSTRUCTIONAL_RE.exec(trimmed)
  if (enHit) return enHit[0]
  const zhHit = ZH_INSTRUCTIONAL_RE.exec(trimmed)
  if (zhHit) return zhHit[0]
  return null
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow instructional, onboarding, confirmation, or empty-state filler copy in frontend UI (aria-* exempted)',
    },
    schema: [],
    messages: {
      noInstructionalCopy:
        '零说明文字门禁：禁止在界面显示操作引导或提示套话「{{hit}}」（见 docs/interaction-design.md §4）；请改用图标状态、角标、微动效或环境暗示（屏幕阅读器语义请写 aria-label）。',
    },
  },

  create(context) {
    return {
      JSXText(node) {
        const hit = _matchCopy(node.value)
        if (hit) {
          context.report({
            node,
            messageId: 'noInstructionalCopy',
            data: { hit },
          })
        }
      },

      Literal(node) {
        if (typeof node.value !== 'string' || _isExemptLiteralContext(node)) {
          return
        }
        const hit = _matchCopy(node.value)
        if (hit) {
          context.report({
            node,
            messageId: 'noInstructionalCopy',
            data: { hit },
          })
        }
      },
    }
  },
}
