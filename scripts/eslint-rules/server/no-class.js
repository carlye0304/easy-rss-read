'use strict'

/**
 * 禁止在后端新增或保留 Java 式 OOP class（含 interface + implements，全仓永久零基线）：
 * 1. 领域实体请改用只读普通数据结构 + 顶层纯函数；
 * 2. 应用用例、基础设施与工具请改用顶层函数或闭包工厂（借助 infra/db.ts 的 db()/withTx()，单测用 jest.mock 拦截外部边界）；
 * 3. 仅一类运行期硬边界豁免：直接或间接继承 Error 的异常类（Hatchet task 已全面改用纯对象 task({ ..., run }) 声明）。
 */

const ANON_CLASS = 'anonymous'

function _isErrorSubclass(node) {
  const sup = node.superClass
  if (!sup) {
    return false
  }
  if (sup.type === 'Identifier') {
    return sup.name === 'Error' || sup.name.endsWith('Error')
  }
  if (sup.type === 'MemberExpression' && !sup.computed && sup.property.type === 'Identifier') {
    return sup.property.name === 'Error' || sup.property.name.endsWith('Error')
  }
  return false
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow class declarations and expressions in server-node except Error subclasses (zero baseline)',
    },
    schema: [],
    messages: {
      noClass:
        '后端禁止新增或保留 class「{{name}}」（含 interface + implements）：领域实体请改用普通数据与纯函数，用例、基础设施、工具与 Hatchet task 请改用顶层函数或对象声明（仅 Error 子类例外）。',
    },
  },

  create(context) {
    function _checkClass(node) {
      if (_isErrorSubclass(node)) {
        return
      }
      const name = node.id && node.id.type === 'Identifier' ? node.id.name : ANON_CLASS
      context.report({ node, messageId: 'noClass', data: { name } })
    }

    return {
      ClassDeclaration: _checkClass,
      ClassExpression: _checkClass,
    }
  },
}
