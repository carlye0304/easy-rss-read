'use strict'

/**
 * 强约束前后端不再给自解释代码强凑装饰性或流水账注释：
 * 禁用“文件作用：”模板前缀、纯 re-export 废话、枚举派生类型重复注释、
 * 同文件重复注释、复述类型名的机械短套话，以及按“1. 2. 3.”逐行复述代码的编号流水账。
 */

const path = require('path')

const BARREL_FILLER_PHRASES = [
  '对外导出入口',
  '对外聚合入口',
  '统一对外入口',
  '统一对外聚合入口',
  '对外暴露入口',
]

const MECHANICAL_SUFFIXES = [
  '类型',
  '状态类型',
  '分类类型',
  '错误码类型',
  '入参',
  '参数',
  '请求入参',
  '返回结果',
  '返回结构',
  '响应结构',
  '接口载荷',
  '原始载荷',
  '原始返回体',
  '原始返回壳',
]

function _stripLinePrefix(line) {
  let trimmed = line.trim()
  while (trimmed.startsWith('*')) {
    trimmed = trimmed.slice(1).trim()
  }
  return trimmed
}

function _cleanCommentText(raw) {
  return raw.split('\n').map(_stripLinePrefix).filter(Boolean).join(' ').trim()
}

function _readStepNumber(line) {
  let i = 0
  while (i < line.length && line[i] >= '0' && line[i] <= '9') {
    i += 1
  }
  if (i === 0 || i >= line.length) {
    return null
  }
  const sep = line[i]
  if (sep !== '.' && sep !== '、' && sep !== ')') {
    return null
  }
  if (sep === '.') {
    const next = line[i + 1]
    if (!next || (next >= '0' && next <= '9')) {
      return null
    }
  }
  return Number(line.slice(0, i))
}

function _hasInlineNumberedSteps(line) {
  if (_readStepNumber(line) !== 1) {
    return false
  }
  return line.includes(' 2.') || line.includes('；2.') || line.includes(' 2、') || line.includes('；2、')
}

function _hasBlockNumberedList(raw) {
  const lines = raw.split('\n').map(_stripLinePrefix).filter(Boolean)
  let seenOne = false
  for (const line of lines) {
    if (_hasInlineNumberedSteps(line)) {
      return true
    }
    const step = _readStepNumber(line)
    if (step === 1) {
      seenOne = true
      continue
    }
    if (seenOne && step === 2) {
      return true
    }
  }
  return false
}

function _collectAdjacentLineListStarts(comments) {
  const reported = new Set()
  let runStart = null
  let seenOne = false
  let prevEndLine = -2

  for (const comment of comments) {
    if (comment.type !== 'Line') {
      runStart = null
      seenOne = false
      prevEndLine = -2
      continue
    }
    const isAdjacent = comment.loc.start.line === prevEndLine + 1
    if (!isAdjacent) {
      runStart = null
      seenOne = false
    }
    prevEndLine = comment.loc.end.line

    const text = comment.value.trim()
    const step = _readStepNumber(text)
    if (step === 1) {
      runStart = comment
      seenOne = true
    } else if (seenOne && step === 2 && runStart) {
      reported.add(runStart)
      runStart = null
      seenOne = false
    }
  }
  return reported
}

function _stripTrailingPunct(text) {
  let out = text.trim()
  while (out.endsWith('。') || out.endsWith('.') || out.endsWith('：') || out.endsWith(':')) {
    out = out.slice(0, -1).trim()
  }
  return out
}

function _isPureBarrel(programNode) {
  if (!programNode.body.length) {
    return false
  }
  return programNode.body.every((stmt) => (
    stmt.type === 'ExportAllDeclaration'
    || (stmt.type === 'ExportNamedDeclaration' && Boolean(stmt.source))
  ))
}

function _isDerivedEnumType(stmt) {
  const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
  if (!decl || decl.type !== 'TSTypeAliasDeclaration') {
    return false
  }
  const ann = decl.typeAnnotation
  return Boolean(
    ann
    && ann.type === 'TSIndexedAccessType'
    && ann.objectType?.type === 'TSTypeQuery'
    && ann.indexType?.type === 'TSTypeOperator'
    && ann.indexType.operator === 'keyof',
  )
}

function _isMechanicalShortStub(cleaned) {
  // 带括号说明、逗号、分号、冒号的注释通常含补充上下文，不按机械短套话误杀。
  if (
    cleaned.includes('（')
    || cleaned.includes('(')
    || cleaned.includes('，')
    || cleaned.includes('；')
    || cleaned.includes('：')
    || cleaned.includes('、')
  ) {
    return false
  }
  const core = _stripTrailingPunct(cleaned)
  if (!core || core.length > 18) {
    return false
  }
  return MECHANICAL_SUFFIXES.some((suffix) => core.endsWith(suffix))
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow boilerplate, filler, and numbered play-by-play comments',
    },
    schema: [],
    messages: {
      noFilePurposeTemplate: '不要写“文件作用：”模板套话；如果文件有非显然的约束或避坑说明请直接写清原因，否则直接删掉注释。',
      noBarrelFiller: '纯重导出入口 index.ts 无需写“对外导出/聚合入口”类废话注释，请删除。',
      noDerivedEnumComment: '枚举派生类型（typeof ENUM[keyof typeof ENUM]）含义已由枚举本身说明，无需再凑注释，请删除。',
      noDuplicateComment: '同一文件内出现重复注释，请删除多余的装饰性注释。',
      noMechanicalStub: '注释“{{text}}”只是复述类型或结构名，没有补充额外信息，请删除或改写为真实业务说明。',
      noNumberedPlayByPlay: '不要按“1. 2. 3.”编号逐行复述代码步骤；只用一两句直白的话说明原因、边界或避坑点。',
    },
  },

  create(context) {
    const sourceCode = context.sourceCode
    const basename = path.basename(context.filename || '')

    return {
      Program(node) {
        const isPureIndexBarrel = basename === 'index.ts' && _isPureBarrel(node)
        const comments = sourceCode.getAllComments()
        const seenTexts = new Set()
        const adjacentLineListStarts = _collectAdjacentLineListStarts(comments)

        // 先收集绑定在枚举派生类型上的注释，避免重复报两条错误。
        const derivedComments = new Set()
        for (const stmt of node.body) {
          if (!_isDerivedEnumType(stmt)) {
            continue
          }
          for (const comment of sourceCode.getCommentsBefore(stmt)) {
            derivedComments.add(comment)
            context.report({
              loc: comment.loc,
              messageId: 'noDerivedEnumComment',
            })
          }
        }

        for (const comment of comments) {
          if (derivedComments.has(comment)) {
            continue
          }
          const cleaned = _cleanCommentText(comment.value)
          if (!cleaned) {
            continue
          }

          if (cleaned.startsWith('文件作用：') || cleaned.startsWith('文件作用:')) {
            context.report({
              loc: comment.loc,
              messageId: 'noFilePurposeTemplate',
            })
            continue
          }

          if (isPureIndexBarrel && BARREL_FILLER_PHRASES.some((p) => cleaned.includes(p))) {
            context.report({
              loc: comment.loc,
              messageId: 'noBarrelFiller',
            })
            continue
          }

          if (
            (comment.type === 'Block' && _hasBlockNumberedList(comment.value))
            || adjacentLineListStarts.has(comment)
          ) {
            context.report({
              loc: comment.loc,
              messageId: 'noNumberedPlayByPlay',
            })
            continue
          }

          const normalized = _stripTrailingPunct(cleaned)
          if (normalized.length >= 4 && seenTexts.has(normalized)) {
            context.report({
              loc: comment.loc,
              messageId: 'noDuplicateComment',
            })
            continue
          }
          seenTexts.add(normalized)

          if (_isMechanicalShortStub(cleaned)) {
            context.report({
              loc: comment.loc,
              messageId: 'noMechanicalStub',
              data: { text: cleaned },
            })
          }
        }
      },
    }
  },
}
