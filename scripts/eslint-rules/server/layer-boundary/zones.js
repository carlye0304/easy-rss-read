'use strict'

/**
 * 后端 apps/server/src/ 分层、domain/published 公开字典及跨业务域依赖方向的唯一登记表：
 * 顶层目录按严格有向无环图（DAG）单向依赖：
 * entry -> routes -> flows -> domains -> gateway -> infra -> config -> util
 * 单个业务域内部三层严格单向：
 * application -> domain / infrastructure；infrastructure -> domain；domain 零上层/零基建依赖。
 */

const SERVER_ZONE = Object.freeze({
  ENTRY: 'entry',
  ROUTES: 'routes',
  FLOWS: 'flows',
  DOMAINS: 'domains',
  GATEWAY: 'gateway',
  INFRA: 'infra',
  CONFIG: 'config',
  UTIL: 'util',
  TYPES: 'types',
})

const DOMAIN_SUBLAYER = Object.freeze({
  APPLICATION: 'application',
  DOMAIN: 'domain',
  INFRASTRUCTURE: 'infrastructure',
})

const ALLOWED_ZONE_DEPS = Object.freeze({
  [SERVER_ZONE.ENTRY]: [
    SERVER_ZONE.ROUTES,
    SERVER_ZONE.FLOWS,
    SERVER_ZONE.DOMAINS,
    SERVER_ZONE.INFRA,
    SERVER_ZONE.CONFIG,
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.ROUTES]: [
    SERVER_ZONE.FLOWS,
    SERVER_ZONE.DOMAINS,
    SERVER_ZONE.INFRA,
    SERVER_ZONE.CONFIG,
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.FLOWS]: [
    SERVER_ZONE.DOMAINS,
    SERVER_ZONE.INFRA,
    SERVER_ZONE.CONFIG,
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.DOMAINS]: [
    SERVER_ZONE.GATEWAY,
    SERVER_ZONE.INFRA,
    SERVER_ZONE.CONFIG,
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.GATEWAY]: [
    SERVER_ZONE.INFRA,
    SERVER_ZONE.CONFIG,
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.INFRA]: [
    SERVER_ZONE.CONFIG,
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.CONFIG]: [
    SERVER_ZONE.UTIL,
  ],
  [SERVER_ZONE.UTIL]: [],
  [SERVER_ZONE.TYPES]: [],
})

const ALLOWED_SUBLAYER_DEPS = Object.freeze({
  [DOMAIN_SUBLAYER.APPLICATION]: [
    DOMAIN_SUBLAYER.DOMAIN,
    DOMAIN_SUBLAYER.APPLICATION,
    DOMAIN_SUBLAYER.INFRASTRUCTURE,
  ],
  [DOMAIN_SUBLAYER.INFRASTRUCTURE]: [
    DOMAIN_SUBLAYER.DOMAIN,
  ],
  [DOMAIN_SUBLAYER.DOMAIN]: [
    DOMAIN_SUBLAYER.DOMAIN,
  ],
})

/**
 * 四大核心业务域有向无环依赖白名单：
 * feeds（RSS 源与文章基础域）<- ai（清洗/翻译/查词）<- cards（句子 SRS 复习卡）<- boards（MarginNote 跨篇整理画布）
 */
const ALLOWED_DOMAIN_DEPS = Object.freeze({
  feeds: [],
  ai: ['feeds'],
  cards: ['feeds', 'ai'],
  boards: ['feeds', 'cards'],
  tutor: [],
})

const SRC_ZONE_BY_DIR = Object.freeze({
  routes: SERVER_ZONE.ROUTES,
  flows: SERVER_ZONE.FLOWS,
  domains: SERVER_ZONE.DOMAINS,
  gateway: SERVER_ZONE.GATEWAY,
  infra: SERVER_ZONE.INFRA,
  config: SERVER_ZONE.CONFIG,
  util: SERVER_ZONE.UTIL,
  types: SERVER_ZONE.TYPES,
})

const VALID_SUBLAYERS = new Set(Object.values(DOMAIN_SUBLAYER))

function classifyServerFile(rel) {
  if (!rel.startsWith('apps/server/src/')) {
    return null
  }
  const rest = rel.slice('apps/server/src/'.length).split('/')
  if (rest.length === 1) {
    return {
      zone: SERVER_ZONE.ENTRY,
      domain: null,
      sublayer: null,
      isPublished: false,
      unknownPart: null,
    }
  }
  const dir = rest[0]
  const zone = Object.prototype.hasOwnProperty.call(SRC_ZONE_BY_DIR, dir) ? SRC_ZONE_BY_DIR[dir] : null
  if (!zone) {
    return {
      zone: null,
      domain: null,
      sublayer: null,
      isPublished: false,
      unknownPart: `apps/server/src/${dir}`,
    }
  }
  if (zone !== SERVER_ZONE.DOMAINS) {
    return {
      zone,
      domain: null,
      sublayer: null,
      isPublished: false,
      unknownPart: null,
    }
  }
  const domain = rest[1] || null
  const sub = rest[2] || null
  const sublayer = sub && VALID_SUBLAYERS.has(sub) ? sub : null
  const isPublished = sublayer === DOMAIN_SUBLAYER.DOMAIN && rest[3] === 'published'
  return {
    zone,
    domain,
    sublayer,
    isPublished,
    unknownPart: sublayer ? null : (sub ? `apps/server/src/domains/${domain}/${sub}` : `apps/server/src/domains/${domain}`),
  }
}

module.exports = {
  ALLOWED_DOMAIN_DEPS,
  ALLOWED_SUBLAYER_DEPS,
  ALLOWED_ZONE_DEPS,
  DOMAIN_SUBLAYER,
  SERVER_ZONE,
  classifyServerFile,
}
