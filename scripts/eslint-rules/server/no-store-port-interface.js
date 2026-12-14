'use strict'

/**
 * 禁止在后端 domains/<domain>/application/ 声明带方法签名的 Java 式单实现端口接口（零基线）
 * （不限 *Store/*Repository 后缀，凡含方法成员的 interface 如 *Application/*Config/*Service/*History 一律拦截）：
 * 用例直接 import 目标模块顶层函数并在单测中用 jest.mock 拦截，纯数据 DTO 接口不受影响。
 */

function _containsFunctionType(typeNode) {
  if (!typeNode) {
    return false
  }
  if (typeNode.type === 'TSFunctionType') {
    return true
  }
  if (typeNode.type === 'TSParenthesizedType') {
    return _containsFunctionType(typeNode.typeAnnotation)
  }
  if (typeNode.type === 'TSUnionType' || typeNode.type === 'TSIntersectionType') {
    return typeNode.types.some(_containsFunctionType)
  }
  return false
}

function _hasMethodMember(interfaceNode) {
  const members = interfaceNode.body?.body || []
  return members.some((member) => (
    member.type === 'TSMethodSignature'
    || (member.type === 'TSPropertySignature' && _containsFunctionType(member.typeAnnotation?.typeAnnotation))
  ))
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow declaring method-bearing port interfaces under server-node domains/*/application/',
    },
    schema: [],
    messages: {
      noStorePortInterface:
        '应用层禁止新增带方法签名的端口接口「{{name}}」样板；请直接 import 目标模块顶层函数，单测用 jest.mock 拦截。',
    },
  },

  create(context) {
    return {
      TSInterfaceDeclaration(node) {
        if (!node.id || !_hasMethodMember(node)) {
          return
        }
        context.report({
          node: node.id,
          messageId: 'noStorePortInterface',
          data: { name: node.id.name },
        })
      },
    }
  },
}
