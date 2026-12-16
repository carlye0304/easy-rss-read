'use strict'

/**
 * 限制标识符命名长度（最多 3 个单词、15 个字符），避免过度冗长的命名堆叠：
 * 1. 微信小程序原生页面/应用生命周期钩子不可改名，统一豁免；
 * 2. 全仓已彻底零基线，除配置显式 allow 的第三方库与原生方法名外，一律按 error 强约束。
 */

const {
  NAME_LIMIT_MESSAGES,
  isExports,
  isLocalMethod,
  isModuleExports,
  measureNameLimit,
  readName,
  unwrap,
} = require('./name-limit-core')

/** 框架规定的原生 Hook / 生命周期名（无法由业务改名），统一豁免。 */
const WECHAT_NATIVE_HOOKS = new Set([
  'useSyncExternalStore',
  'useImperativeHandle',
  'useInsertionEffect',
  'useDeferredValue',
])

module.exports = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          allow: {
            type: 'array',
            items: { type: 'string' },
          },
          forbidBaseline: {
            type: 'boolean',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      ...NAME_LIMIT_MESSAGES,
    },
  },

  create(context) {
    const checked = new WeakSet()
    const source = context.sourceCode
    const options = context.options[0] || {}
    const allowedNames = new Set(Array.isArray(options.allow) ? options.allow : [])

    function checkName(node, computed = false) {
      if (checked.has(node)) return
      const name = readName(node, computed)
      if (!name) return
      checked.add(node)
      if (WECHAT_NATIVE_HOOKS.has(name) || allowedNames.has(name)) return

      const violation = measureNameLimit(name)
      if (!violation) return

      context.report({
        node,
        messageId: violation.messageId,
        data: violation.data,
      })
    }

    function checkBindings(node) {
      for (const variable of source.getDeclaredVariables(node)) {
        for (const id of variable.identifiers) checkName(id)
      }
    }

    function checkMember(node) {
      checkName(node.key, node.computed)
    }

    function checkExportObj(node) {
      const value = unwrap(node)
      if (value.type !== 'ObjectExpression') return
      for (const property of value.properties) {
        if (property.type === 'Property') checkMember(property)
      }
    }

    return {
      'VariableDeclaration, CatchClause, ClassDeclaration, ClassExpression': checkBindings,
      ':function, TSDeclareFunction, TSEmptyBodyFunctionExpression, TSFunctionType': checkBindings,
      ImportDeclaration(node) {
        if (node.importKind === 'type') return
        for (const item of node.specifiers) {
          if (item.importKind !== 'type') checkName(item.local)
        }
      },
      TSImportEqualsDeclaration(node) {
        if (node.importKind !== 'type') checkName(node.id)
      },
      ExportSpecifier(node) {
        if (node.exportKind === 'type' || node.parent.exportKind === 'type') return
        const renamed = readName(node.exported, false) !== readName(node.local, false)
        if (renamed || node.parent.source) checkName(node.exported)
      },
      ExportAllDeclaration(node) {
        if (node.exportKind !== 'type' && node.exported) checkName(node.exported)
      },
      TSExportAssignment: (node) => checkExportObj(node.expression),
      'MethodDefinition, PropertyDefinition, AccessorProperty, TSAbstractMethodDefinition, TSAbstractPropertyDefinition, TSAbstractAccessorProperty': checkMember,
      TSMethodSignature(node) {
        checkMember(node)
        checkBindings(node)
      },
      'TSPropertySignature[typeAnnotation.typeAnnotation.type="TSFunctionType"]': checkMember,
      Property(node) {
        if (node.parent.type !== 'ObjectExpression') return
        const owner = node.parent.parent
        if (
          owner
          && owner.type === 'Property'
          && readName(owner.key, owner.computed) === 'observers'
          && node.key.type === 'Literal'
          && typeof node.key.value === 'string'
          && (node.key.value.includes(',') || node.key.value.includes('.'))
        ) {
          return
        }
        if (node.method || node.kind !== 'init' || isLocalMethod(node.value, source)) checkMember(node)
      },
      'AssignmentExpression[operator="="]'(node) {
        const { left, right } = node
        if (left.type !== 'MemberExpression') return
        if (isModuleExports(left, source)) checkExportObj(right)
        if (isExports(left.object, source) || isLocalMethod(right, source)) {
          checkName(left.property, left.computed)
        }
      },
    }
  },
}
