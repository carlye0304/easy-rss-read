'use strict'

/**
 * 后端整仓分层（apps/server/src/）、domain/published 公开字典与跨业务域隔离门禁：
 * 顶层目录严格按 zones.js 声明的 DAG 单向引用（entry -> routes -> flows -> domains -> gateway -> infra -> config -> util）；
 * routes 必须经过 domains/<d>/application 或 flows 访问领域能力，禁止直连 infrastructure、gateway 或直调私有 domain 函数；
 * 业务域内部三层严格单向（禁 infrastructure -> application 与跨域 infrastructure -> infrastructure）；
 * 严禁跨业务域 application 互调或跨域引用非 published 的私有 domain 文件。
 */

const fs = require('node:fs')
const path = require('node:path')
const { getExportedFunctions } = require('./exports')
const {
  ALLOWED_DOMAIN_DEPS,
  ALLOWED_SUBLAYER_DEPS,
  ALLOWED_ZONE_DEPS,
  DOMAIN_SUBLAYER,
  SERVER_ZONE,
  classifyServerFile,
} = require('./zones')

const ENTRY_ZONES = new Set([
  SERVER_ZONE.ENTRY,
  SERVER_ZONE.ROUTES,
])
const DOMAIN_BOUNDARY_OWNED_ZONES = new Set([
  SERVER_ZONE.CONFIG,
  SERVER_ZONE.INFRA,
  SERVER_ZONE.ROUTES,
  SERVER_ZONE.FLOWS,
  SERVER_ZONE.GATEWAY,
])
const FORBIDDEN_WEB_PKGS = new Set([
  '@easy-rss/web',
  'react',
  'react-dom',
  'lucide-react',
  '@capacitor/core',
  '@capacitor/cli',
])

function _toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function _stripExt(relPath) {
  if (relPath.endsWith('.ts') || relPath.endsWith('.js')) {
    return relPath.slice(0, -3)
  }
  return relPath
}

function _resolveTarget(filename, cwd, spec) {
  let abs = null
  if (spec.startsWith('@/')) {
    abs = path.join(cwd, 'apps', 'server', 'src', spec.slice(2))
  } else if (spec.startsWith('.')) {
    abs = path.resolve(path.dirname(filename), spec)
  } else {
    return null
  }
  const stripped = _stripExt(abs)
  const candidates = [
    `${stripped}.ts`,
    `${stripped}.js`,
    path.join(stripped, 'index.ts'),
    path.join(stripped, 'index.js'),
    abs,
  ]
  const found = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
  return {
    abs: found || null,
    rel: _toPosix(path.relative(cwd, found || stripped)),
  }
}

function _readImportedRuntimeFns(stmtNode, exportedFns) {
  if (!stmtNode || exportedFns.size === 0) {
    return []
  }
  if (stmtNode.type === 'ImportDeclaration') {
    if (stmtNode.importKind === 'type') {
      return []
    }
    const hits = []
    for (const item of stmtNode.specifiers || []) {
      if (item.type === 'ImportNamespaceSpecifier') {
        return Array.from(exportedFns)
      }
      if (item.type === 'ImportDefaultSpecifier' && exportedFns.has('default')) {
        hits.push('default')
        continue
      }
      if (item.type === 'ImportSpecifier' && item.importKind !== 'type') {
        const origName = item.imported && item.imported.name ? item.imported.name : ''
        if (exportedFns.has(origName)) {
          hits.push(origName)
        }
      }
    }
    return hits
  }
  if (stmtNode.type === 'ExportNamedDeclaration') {
    if (stmtNode.exportKind === 'type') {
      return []
    }
    const hits = []
    for (const item of stmtNode.specifiers || []) {
      if (item.exportKind === 'type') {
        continue
      }
      const origName = item.local && item.local.name ? item.local.name : ''
      if (exportedFns.has(origName)) {
        hits.push(origName)
      }
    }
    return hits
  }
  if (stmtNode.type === 'ExportAllDeclaration') {
    return stmtNode.exportKind === 'type' ? [] : Array.from(exportedFns)
  }
  return []
}

function _isDomainRegistered(domain) {
  return Boolean(domain && Object.prototype.hasOwnProperty.call(ALLOWED_DOMAIN_DEPS, domain))
}

function _isAllowedPublishedFnName(name) {
  return Boolean(name && name.startsWith('is') && name.length > 2 && name[2] >= 'A' && name[2] <= 'Z')
}

function _isFunctionLikeInit(node) {
  if (!node) return false
  return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression'
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce apps/server/src/ DAG, domain/published purity, and inter-domain isolation',
    },
    schema: [],
    messages: {
      unknownZone:
        '后端顶层目录「{{dir}}」未在 scripts/eslint-rules/server/layer-boundary/zones.js 中登记，请先登记其所属分层与允许依赖方向。',
      unknownDomain:
        '业务域「{{domain}}」未在 scripts/eslint-rules/server/layer-boundary/zones.js 的 ALLOWED_DOMAIN_DEPS 中登记，请先登记并保持整体无环。',
      unknownSublayer:
        '业务域文件「{{file}}」必须归入 domain/、application/ 或 infrastructure/ 三层目录之一，禁止散放在域根目录或未登记子目录。',
      forbiddenZone:
        '后端顶层分层越界：「{{fromZone}}」不允许依赖「{{toZone}}」（目标：{{target}}），请严格遵循 routes -> application -> domain/infrastructure/gateway 单向依赖。',
      serverMustBeTs:
        '后端 apps/server/src/ 禁止新增或保留 JavaScript 源码文件「{{file}}」，请统一使用 .ts。',
      forbiddenPrivateDomain:
        '跨领域层 flows/ 禁止访问业务域私有领域文件（目标：{{target}}），仅允许调用各域 application/ 与 domain/published/。',
      forbiddenSublayer:
        '领域分层越界：「{{fromDomain}}/{{fromSub}}」不允许依赖「{{toDomain}}/{{toSub}}」（目标：{{target}}）；infrastructure 只能依赖本域 domain，禁止反向依赖 application。',
      forbiddenDomain:
        '跨业务域依赖越界：「{{fromDomain}}」不允许依赖「{{toDomain}}」（允许列表：[{{allowed}}]；目标：{{target}}），请保持业务域依赖严格无环。',
      forbiddenPublishedBackRef:
        '公开字典 domain/published/ 必须保持纯叶子节点，禁止反向引用同域私有文件「{{target}}」。',
      forbiddenPublishedLogic:
        '公开字典 domain/published/ 仅允许导出冻结枚举、纯类型或 is* 类型守卫，禁止导出业务计算函数「{{name}}」。',
      forbiddenExternalInfra:
        '领域基础设施对外封闭：禁止域外模块直连「{{toDomain}}/infrastructure」（目标：{{target}}）；请通过该域 application 暴露能力。',
      forbiddenCrossDomainApp:
        '禁止跨业务域 application 互调：「{{fromDomain}}/application」不允许依赖「{{toDomain}}/application」（目标：{{target}}）；跨业务域流程请上提到 routes/ 或 flows/。',
      forbiddenCrossDomainModel:
        '禁止跨业务域引用他域私有 domain 文件：「{{fromDomain}}/{{fromSub}}」不允许依赖「{{toDomain}}/domain」（目标：{{target}}）；跨业务域共享类型请放 @easy-rss/shared 或目标域 domain/published/。',
      forbiddenEntryDomainLogic:
        '入口层「{{fromZone}}」禁止直接调用业务域私有 domain/ 函数「{{fn}}」（目标：{{target}}）；请通过对应业务域 application/ 暴露用例。',
      noWebInServer:
        '后端 apps/server 严禁导入前端模块或浏览器 UI 包「{{spec}}」；共享契约请从 `@easy-rss/shared` 导入。',
    },
  },

  create(context) {
    const filename = context.filename
    if (!filename || filename === '<input>' || filename === '<text>') {
      return {}
    }
    const rel = _toPosix(path.relative(context.cwd, filename))
    if (rel.endsWith('.d.ts')) {
      return {}
    }
    const from = classifyServerFile(rel)
    if (!from) {
      return {}
    }

    function _checkCrossZone(stmtNode, node, to, targetRel, targetAbs) {
      const isOwnedByDomainBoundary = from.zone === SERVER_ZONE.DOMAINS
        && from.sublayer === DOMAIN_SUBLAYER.DOMAIN
        && DOMAIN_BOUNDARY_OWNED_ZONES.has(to.zone)
      const allowedZones = ALLOWED_ZONE_DEPS[from.zone] || []
      if (!allowedZones.includes(to.zone)) {
        if (!isOwnedByDomainBoundary) {
          context.report({
            node,
            messageId: 'forbiddenZone',
            data: { fromZone: from.zone, toZone: to.zone, target: targetRel },
          })
        }
        return
      }
      // domain 子层禁止访问 gateway / infra / config（由 server-domain-boundary 报详细提示）
      if (
        from.zone === SERVER_ZONE.DOMAINS
        && from.sublayer === DOMAIN_SUBLAYER.DOMAIN
        && DOMAIN_BOUNDARY_OWNED_ZONES.has(to.zone)
      ) {
        return
      }
      if (
        from.zone === SERVER_ZONE.FLOWS
        && to.zone === SERVER_ZONE.DOMAINS
        && to.sublayer === DOMAIN_SUBLAYER.DOMAIN
        && !to.isPublished
      ) {
        context.report({
          node,
          messageId: 'forbiddenPrivateDomain',
          data: { target: targetRel },
        })
        return
      }
      if (
        ENTRY_ZONES.has(from.zone)
        && to.zone === SERVER_ZONE.DOMAINS
        && to.sublayer === DOMAIN_SUBLAYER.DOMAIN
        && !to.isPublished
        && targetAbs
      ) {
        const exportedFns = getExportedFunctions(targetAbs, context.cwd)
        const hitFns = _readImportedRuntimeFns(stmtNode, exportedFns)
        if (hitFns.length > 0) {
          context.report({
            node,
            messageId: 'forbiddenEntryDomainLogic',
            data: {
              fromZone: from.zone,
              fn: hitFns.join(', '),
              target: targetRel,
            },
          })
        }
        return
      }
      if (to.zone === SERVER_ZONE.DOMAINS && to.sublayer === DOMAIN_SUBLAYER.INFRASTRUCTURE && to.domain) {
        context.report({
          node,
          messageId: 'forbiddenExternalInfra',
          data: {
            toDomain: to.domain,
            target: targetRel,
          },
        })
      }
    }

    function _checkDomainInternal(node, to, targetRel) {
      if (!from.domain || !to.domain) {
        return
      }
      if (from.sublayer === DOMAIN_SUBLAYER.DOMAIN && to.sublayer && to.sublayer !== DOMAIN_SUBLAYER.DOMAIN) {
        return
      }

      if (from.domain !== to.domain && _isDomainRegistered(from.domain)) {
        const allowedDomains = ALLOWED_DOMAIN_DEPS[from.domain]
        if (!allowedDomains.includes(to.domain)) {
          context.report({
            node,
            messageId: 'forbiddenDomain',
            data: {
              fromDomain: from.domain,
              toDomain: to.domain,
              allowed: allowedDomains.join(', '),
              target: targetRel,
            },
          })
          return
        }
      }

      if (!from.sublayer || !to.sublayer) {
        return
      }

      if (from.domain === to.domain) {
        if (from.isPublished && !to.isPublished) {
          context.report({
            node,
            messageId: 'forbiddenPublishedBackRef',
            data: { target: targetRel },
          })
          return
        }
        if (from.sublayer === to.sublayer) {
          return
        }
        const allowedSublayers = ALLOWED_SUBLAYER_DEPS[from.sublayer] || []
        if (!allowedSublayers.includes(to.sublayer)) {
          context.report({
            node,
            messageId: 'forbiddenSublayer',
            data: {
              fromDomain: from.domain,
              fromSub: from.sublayer,
              toDomain: to.domain,
              toSub: to.sublayer,
              target: targetRel,
            },
          })
        }
        return
      }

      if (from.sublayer === DOMAIN_SUBLAYER.INFRASTRUCTURE && to.sublayer !== DOMAIN_SUBLAYER.DOMAIN) {
        context.report({
          node,
          messageId: 'forbiddenSublayer',
          data: {
            fromDomain: from.domain,
            fromSub: from.sublayer,
            toDomain: to.domain,
            toSub: to.sublayer,
            target: targetRel,
          },
        })
        return
      }

      if (to.sublayer === DOMAIN_SUBLAYER.INFRASTRUCTURE) {
        context.report({
          node,
          messageId: 'forbiddenExternalInfra',
          data: {
            toDomain: to.domain,
            target: targetRel,
          },
        })
        return
      }
      if (to.sublayer === DOMAIN_SUBLAYER.APPLICATION) {
        context.report({
          node,
          messageId: 'forbiddenCrossDomainApp',
          data: {
            fromDomain: from.domain,
            toDomain: to.domain,
            target: targetRel,
          },
        })
        return
      }
      if (to.sublayer === DOMAIN_SUBLAYER.DOMAIN && !to.isPublished) {
        context.report({
          node,
          messageId: 'forbiddenCrossDomainModel',
          data: {
            fromDomain: from.domain,
            fromSub: from.sublayer,
            toDomain: to.domain,
            target: targetRel,
          },
        })
      }
    }

    function _checkSpec(stmtNode, node, spec) {
      if (typeof spec !== 'string' || !from.zone) {
        return
      }
      if (FORBIDDEN_WEB_PKGS.has(spec) || spec.startsWith('react/') || spec.startsWith('@capacitor/')) {
        context.report({
          node,
          messageId: 'noWebInServer',
          data: { spec },
        })
        return
      }
      const target = _resolveTarget(filename, context.cwd, spec)
      if (!target) {
        return
      }
      const targetRel = target.rel
      if (targetRel.startsWith('apps/web/')) {
        context.report({
          node,
          messageId: 'noWebInServer',
          data: { spec },
        })
        return
      }
      const to = classifyServerFile(targetRel)
      if (!to || !to.zone) {
        return
      }
      if (from.zone !== to.zone) {
        _checkCrossZone(stmtNode, node, to, targetRel, target.abs)
        return
      }
      if (from.zone === SERVER_ZONE.DOMAINS) {
        _checkDomainInternal(node, to, targetRel)
      }
    }

    function _checkPublishedExport(node) {
      if (!from.isPublished || !node.declaration) {
        return
      }
      const decl = node.declaration
      if (decl.type === 'FunctionDeclaration' && decl.id) {
        if (!_isAllowedPublishedFnName(decl.id.name)) {
          context.report({
            node: decl.id,
            messageId: 'forbiddenPublishedLogic',
            data: { name: decl.id.name },
          })
        }
        return
      }
      if (decl.type === 'VariableDeclaration') {
        for (const item of decl.declarations) {
          if (item.id.type === 'Identifier' && _isFunctionLikeInit(item.init)) {
            if (!_isAllowedPublishedFnName(item.id.name)) {
              context.report({
                node: item.id,
                messageId: 'forbiddenPublishedLogic',
                data: { name: item.id.name },
              })
            }
          }
        }
      }
    }

    return {
      Program(node) {
        if (!from.zone && from.unknownPart) {
          context.report({
            node,
            messageId: 'unknownZone',
            data: { dir: from.unknownPart },
          })
          return
        }
        if (!rel.endsWith('.ts')) {
          context.report({
            node,
            messageId: 'serverMustBeTs',
            data: { file: rel },
          })
          return
        }
        if (from.zone === SERVER_ZONE.DOMAINS) {
          if (!_isDomainRegistered(from.domain)) {
            context.report({
              node,
              messageId: 'unknownDomain',
              data: { domain: from.domain || '' },
            })
            return
          }
          if (!from.sublayer) {
            context.report({
              node,
              messageId: 'unknownSublayer',
              data: { file: rel },
            })
          }
        }
      },

      ImportDeclaration(node) {
        _checkSpec(node, node.source, node.source?.value)
      },

      ExportNamedDeclaration(node) {
        if (node.source) {
          _checkSpec(node, node.source, node.source.value)
        }
        _checkPublishedExport(node)
      },

      ExportAllDeclaration(node) {
        _checkSpec(node, node.source, node.source?.value)
      },

      ImportExpression(node) {
        if (node.source && node.source.type === 'Literal' && typeof node.source.value === 'string') {
          _checkSpec(node, node.source, node.source.value)
        }
      },

      CallExpression(node) {
        if (
          node.callee.type === 'Identifier'
          && node.callee.name === 'require'
          && node.arguments.length === 1
          && node.arguments[0].type === 'Literal'
          && typeof node.arguments[0].value === 'string'
        ) {
          _checkSpec(node, node.arguments[0], node.arguments[0].value)
        }
      },
    }
  },
}
