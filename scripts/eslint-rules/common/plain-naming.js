'use strict'

/**
 * 限制文件名、目录名、声明符号、导入/导出别名、函数参数与数据字段名使用黑名单词汇：
 * 禁止堆砌空泛抽象架构词（manager / helper / dto / impl 等）与生造晦涩半截缩写（cfg / mgr / cb / stat 等）。
 */

const path = require('node:path')

const SEPARATORS = new Set(['_', '$', '-', ' ', '/', '\\', '.'])

const BANNED_WORDS = Object.freeze({
  observability: '请改用 metrics（放指标常量）或 log（放日志工具），不要用抽象词 observability',
  admission: '请直接写具体锁、限流或校验动作（如 submit-lock / quota / guard），不要用抽象词 admission',
  projection: '请直接写具体视图或读取模型名，不要用抽象词 projection',
  orchestration: '请直接用具体业务流程名，不要用抽象词 orchestration',
  orchestrator: '请直接用具体业务流程名，不要用抽象词 orchestrator',
  coordinator: '请直接用具体业务流程名，不要用抽象词 coordinator',
  presenter: '请直接放在入口或按具体格式化职责命名，避免空泛的 presenter',
  manager: '请按具体业务职责命名，避免万能 manager',
  processor: '请按具体处理动作命名，避免万能 processor',
  helper: '请按具体能力命名，避免万能 helper',
  helpers: '请按具体能力命名，避免万能 helpers',
  sink: '不要用抽象词 sink，请改为返回结构化结果，或按具体动作命名',
  mediator: '不要用空泛架构词 mediator，请直接写具体业务职责',
  broker: '不要用空泛架构词 broker，请直接写具体业务职责',
  delegate: '不要用空泛架构词 delegate，请直接写具体调用目标或动作',
  transformer: '不要用空泛架构词 transformer，请改用具体动作名（如 format / parse / toXxx）',
  converter: '不要用空泛架构词 converter，请改用具体动作名（如 format / parse / toXxx）',
  normalizer: '不要用空泛架构词 normalizer，请改用具体动作名（如 clean / parse）',
  executor: '不要用空泛架构词 executor，请直接写具体执行动作名',
  wrapper: '不要用空泛架构词 wrapper，请直接写具体职责或去掉无意义包装层',
  registrar: '不要用空泛架构词 registrar，请改用具体注册函数或列表名',
  accessor: '不要用空泛架构词 accessor，请改用具体读写函数名（如 read / load）',
  mutator: '不要用空泛架构词 mutator，请改用具体修改动作名',
  invoker: '不要用空泛架构词 invoker，请直接写具体调用动作名',
  interactor: '不要用空泛架构词 interactor，请直接用具体业务用例名',
  usecase: '不要在命名里重复后缀 usecase，请直接写具体业务动作名',
  dto: '不要用 Java 式缩写 dto，请直接用业务语义类型名（如 FeedItem / CardSummary）',
  vo: '不要用 Java 式缩写 vo，请直接用业务视图类型名（如 ArticleView）',
  po: '不要用 Java 式缩写 po，请直接用记录或模型名（如 FeedRecord）',
  bo: '不要用 Java 式缩写 bo，请直接用领域模型名',
  dao: '不要用 Java 式缩写 dao，请改用 store 或具体读写函数名',
  impl: '不要用 Java 式后缀 impl，请直接写具体实现方式（如 sqlite / freshrss / openai）',

  restr: '不要生造截断词 restr，请改用 gate / limit / restricted 等完整词',
  avail: '不要生造截断词 avail，请改用 open / ready / available 等完整词',
  nonavail: '不要生造截断词 nonavail，请改用 empty / closed / missing 等具体词',
  unavail: '不要生造截断词 unavail，请改用 missing / closed / offline 等完整词',
  stat: '不要把 status 截成 stat（易与统计混淆），请改用 status / syncStatus 等完整词',
  dur: '不要生造截断词 dur，请改用 stay / time / duration 等完整词',
  chan: '不要生造截断词 chan，请改用 channel / route / entry 等完整词',
  notif: '不要生造截断词 notif，请改用 notice / notify 等完整词',
  inst: '不要生造截断词 inst，请改用 page / target / instance 等完整词',
  cfg: '不要生造截断词 cfg，请改用 config / option 等完整词',
  mgr: '不要生造截断词 mgr，请按具体业务职责命名',
  proc: '不要生造截断词 proc，请按具体处理动作命名',
  hdl: '不要生造截断词 hdl，请直接写具体对象名或动作名',
  cb: '不要用晦涩缩写 cb，请按回调语义命名（如 onDone / onFail）',
  compat: '不要生造截断词 compat，请直接写具体版本或业务用途',
  priv: '不要生造截断词 priv，请改用 private / internal 等完整词',
  norm: '不要生造截断词 norm，请改用 clean / parse / normalize 等完整词',
  conv: '不要生造截断词 conv，请改用 format / parse / convert 等完整词',
  xform: '不要生造截断词 xform，请改用 format / map 等直白动词',
  appl: '不要生造截断词 appl，请改用 apply / app 等明确命名',
  subm: '不要生造截断词 subm，请改用 submit / form 等完整词',
  cand: '不要生造截断词 cand，请改用 candidate / item 等完整词',
  empl: '不要生造截断词 empl，请改用 employment / work 等完整词',
  dflt: '不要生造截断词 dflt，请改用 default / fallback 等完整词',
  optl: '不要生造截断词 optl，请改用 optional 等完整词',
  reqd: '不要生造截断词 reqd，请改用 required 等完整词',
})

const BANNED_SUFFIX_WORDS = Object.freeze({
  handle: '不要用抽象名词后缀 handle，请直接写具体对象名（如 record / lock / task）',
})

const SOURCE_PREFIXES = [
  'apps/server/src/',
  'apps/web/src/',
  'packages/shared/src/',
]

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _charKind(char) {
  if (!char || SEPARATORS.has(char)) return 'separator'
  if (char >= '0' && char <= '9') return 'digit'
  if (char === char.toUpperCase() && char !== char.toLowerCase()) return 'upper'
  if (char === char.toLowerCase() && char !== char.toUpperCase()) return 'lower'
  return 'other'
}

function _splitWords(text) {
  const chars = Array.from(text)
  const kinds = chars.map(_charKind)
  const words = []
  let current = ''

  for (let index = 0; index < chars.length; index += 1) {
    const ch = chars[index]
    const kind = kinds[index]
    if (kind === 'separator') {
      if (current) {
        words.push(current.toLowerCase())
        current = ''
      }
      continue
    }
    const prev = index > 0 ? kinds[index - 1] : 'separator'
    const next = index + 1 < kinds.length ? kinds[index + 1] : 'separator'
    const camelBoundary = kind === 'upper' && (
      prev === 'lower'
      || prev === 'digit'
      || (prev === 'upper' && next === 'lower')
    )
    if (camelBoundary && current) {
      words.push(current.toLowerCase())
      current = ''
    }
    current += ch
  }
  if (current) {
    words.push(current.toLowerCase())
  }
  return words
}

function _stripSourcePrefix(relPath) {
  for (const prefix of SOURCE_PREFIXES) {
    if (relPath.startsWith(prefix)) {
      return relPath.slice(prefix.length)
    }
  }
  return relPath
}

function _stripExtension(relPath) {
  const lastSlash = relPath.lastIndexOf('/')
  const lastDot = relPath.lastIndexOf('.')
  if (lastDot > lastSlash) {
    return relPath.slice(0, lastDot)
  }
  return relPath
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow abstract architecture jargon in file paths and declared symbol names',
    },
    schema: [],
    messages: {
      abstractPath: '路径「{{relPath}}」包含抽象空词「{{word}}」：{{suggestion}}。',
      abstractSymbol: '命名「{{name}}」包含抽象空词「{{word}}」：{{suggestion}}。',
    },
  },

  create(context) {
    const filename = context.filename
    const isRealFile = Boolean(filename && filename !== '<input>' && filename !== '<text>')
    const currentRel = isRealFile ? _toPosix(path.relative(context.cwd, filename)) : ''

    function _findViolation(name) {
      const words = _splitWords(name)
      for (let i = 0; i < words.length; i += 1) {
        const word = words[i]
        const isLast = i === words.length - 1
        const suggestion = BANNED_WORDS[word] || (isLast ? BANNED_SUFFIX_WORDS[word] : undefined)
        if (suggestion) return { word, suggestion }
      }
      return null
    }

    function _checkSymbol(idNode) {
      if (!idNode || idNode.type !== 'Identifier') return
      const name = idNode.name
      const hit = _findViolation(name)
      if (!hit) return
      context.report({
        node: idNode,
        messageId: 'abstractSymbol',
        data: { name, word: hit.word, suggestion: hit.suggestion },
      })
    }

    function _checkPropKey(keyNode) {
      if (!keyNode) return
      const name = keyNode.type === 'Identifier'
        ? keyNode.name
        : (keyNode.type === 'Literal' && typeof keyNode.value === 'string' ? keyNode.value : null)
      if (!name) return
      const hit = _findViolation(name)
      if (!hit) return
      context.report({
        node: keyNode,
        messageId: 'abstractSymbol',
        data: { name, word: hit.word, suggestion: hit.suggestion },
      })
    }

    function _checkParams(params) {
      for (const param of params) {
        const target = param.type === 'AssignmentPattern'
          ? param.left
          : (param.type === 'RestElement' ? param.argument : param)
        if (target && target.type === 'Identifier') {
          _checkSymbol(target)
        }
      }
    }

    return {
      Program(node) {
        if (!isRealFile) return
        const stripped = _stripExtension(_stripSourcePrefix(currentRel))
        const seen = new Set()
        for (const word of _splitWords(stripped)) {
          const suggestion = BANNED_WORDS[word]
          if (!suggestion || seen.has(word)) continue
          seen.add(word)
          context.report({
            node,
            messageId: 'abstractPath',
            data: { relPath: currentRel, word, suggestion },
          })
        }
      },

      FunctionDeclaration(node) {
        _checkSymbol(node.id)
        _checkParams(node.params)
      },
      FunctionExpression(node) {
        _checkParams(node.params)
      },
      ArrowFunctionExpression(node) {
        _checkParams(node.params)
      },
      ClassDeclaration(node) {
        _checkSymbol(node.id)
      },
      TSInterfaceDeclaration(node) {
        _checkSymbol(node.id)
      },
      TSTypeAliasDeclaration(node) {
        _checkSymbol(node.id)
      },
      TSEnumDeclaration(node) {
        _checkSymbol(node.id)
      },
      VariableDeclarator(node) {
        _checkSymbol(node.id)
      },
      ImportSpecifier(node) {
        if (
          node.imported.type === 'Identifier'
          && node.local.type === 'Identifier'
          && node.local.name !== node.imported.name
        ) {
          _checkSymbol(node.local)
        }
      },
      ExportSpecifier(node) {
        if (
          node.exported.type === 'Identifier'
          && node.local.type === 'Identifier'
          && node.exported.name !== node.local.name
        ) {
          _checkSymbol(node.exported)
        }
      },
      Property(node) {
        if (node.parent.type === 'ObjectExpression' && !node.computed) {
          _checkPropKey(node.key)
        }
      },
      TSPropertySignature(node) {
        if (!node.computed) {
          _checkPropKey(node.key)
        }
      },
    }
  },
}
