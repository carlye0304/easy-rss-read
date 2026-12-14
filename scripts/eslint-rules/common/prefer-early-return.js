'use strict'

/**
 * 鼓励能短路就短路（Early Return / Guard Clause），避免把重分支包在 if 里而把简单兜底留在外面：
 * 1. invertGuardTail：if (cond) { <含嵌套控制流或 >= 3 条语句，且以终止语句结尾> } 无 else，
 *    紧跟其后且仅剩 1 条无嵌套的终止语句（return / throw / fail() / err() / continue / break），
 *    应先反向判断短路尾部再把重分支拉平；
 * 2. collapsibleIf：if (a) { if (b) { ... } } 内外均无 else 且外层只包这一条内层 if，
 *    应合并为 if (a && b) { ... }；
 * 3. wholeFunctionIf：函数体总共只有 1 条语句且是无 else 的重 if（含嵌套或 >= 3 条语句），
 *    应改为 if (!cond) { return; } 提前返回；
 * 4. wholeLoopIf：循环体总共只有 1 条语句且是无 else 的重 if（含嵌套，或 >= 3 条语句且不以 break 结尾），
 *    应改为 if (!cond) { continue; } 提前跳过。
 */

const CONTROL_TYPES = new Set([
  'IfStatement',
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'DoWhileStatement',
  'SwitchStatement',
  'TryStatement',
])

const TERMINATOR_TYPES = new Set([
  'ReturnStatement',
  'ThrowStatement',
  'ContinueStatement',
  'BreakStatement',
])

const NEVER_THROW_FNS = new Set(['fail', 'err'])

const FN_PARENT_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
])

const LOOP_PARENT_TYPES = new Set([
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'DoWhileStatement',
])

const HEAVY_STMT_COUNT = 3

function _isTerminatorStmt(stmt) {
  if (!stmt) {
    return false
  }
  if (TERMINATOR_TYPES.has(stmt.type)) {
    return true
  }
  return (
    stmt.type === 'ExpressionStatement'
    && stmt.expression.type === 'CallExpression'
    && stmt.expression.callee.type === 'Identifier'
    && NEVER_THROW_FNS.has(stmt.expression.callee.name)
  )
}

function _endsWithTerminator(stmts) {
  return stmts.length > 0 && _isTerminatorStmt(stmts[stmts.length - 1])
}

function _endsWithBreak(stmts) {
  return stmts.length > 0 && stmts[stmts.length - 1].type === 'BreakStatement'
}

function _hasControl(stmts) {
  return stmts.some((stmt) => CONTROL_TYPES.has(stmt.type))
}

function _isHeavy(stmts) {
  return _hasControl(stmts) || stmts.length >= HEAVY_STMT_COUNT
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Prefer early return / guard clauses to avoid wrapping heavy branches inside trailing or collapsible ifs',
    },
    schema: [],
    messages: {
      invertGuardTail:
        '此处 if 分支比后续单条终止分支更深/更重，请优先反转条件短路尾部（如 if (!cond) { return ...; }），把主分支拉平。',
      collapsibleIf:
        '外层 if 仅包裹单条无 else 的内层 if，请合并为单条短路条件 if (a && b)。',
      wholeFunctionIf:
        '整个函数体都包在单条无 else 的 if 中，请优先反转条件提前 return，把函数主体拉平。',
      wholeLoopIf:
        '整个循环体都包在单条无 else 的 if 中，请优先反转条件提前 continue，把循环主体拉平。',
    },
  },

  create(context) {
    return {
      BlockStatement(node) {
        const stmts = node.body
        const parent = node.parent
        const isFnBody = Boolean(parent && FN_PARENT_TYPES.has(parent.type))
        const isLoopBody = Boolean(parent && LOOP_PARENT_TYPES.has(parent.type))

        for (let i = 0; i < stmts.length; i += 1) {
          const stmt = stmts[i]
          if (
            stmt.type !== 'IfStatement'
            || stmt.alternate
            || stmt.consequent.type !== 'BlockStatement'
          ) {
            continue
          }

          const inner = stmt.consequent.body
          const tail = stmts.slice(i + 1)

          if (
            inner.length === 1
            && inner[0].type === 'IfStatement'
            && !inner[0].alternate
          ) {
            context.report({ node: stmt, messageId: 'collapsibleIf' })
            continue
          }

          if (
            tail.length === 1
            && _endsWithTerminator(inner)
            && _endsWithTerminator(tail)
            && !_hasControl(tail)
            && _isHeavy(inner)
          ) {
            context.report({ node: stmt, messageId: 'invertGuardTail' })
            continue
          }

          if (isFnBody && stmts.length === 1 && _isHeavy(inner)) {
            context.report({ node: stmt, messageId: 'wholeFunctionIf' })
            continue
          }

          if (
            isLoopBody
            && stmts.length === 1
            && (_hasControl(inner) || (inner.length >= HEAVY_STMT_COUNT && !_endsWithBreak(inner)))
          ) {
            context.report({ node: stmt, messageId: 'wholeLoopIf' })
          }
        }
      },
    }
  },
}
