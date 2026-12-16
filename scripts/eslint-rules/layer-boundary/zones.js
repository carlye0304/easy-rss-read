'use strict'

/**
 * 前端 apps/web/src/ 目录分层的唯一登记表：
 * entry -> views -> components / store / api / domain / util / styles
 * 其中 components 严禁依赖 store 与 api；domain 严禁依赖任何上层或宿主框架。
 */

const ZONE = Object.freeze({
  ENTRY: 'entry',
  VIEWS: 'views',
  COMPONENTS: 'components',
  STORE: 'store',
  API: 'api',
  DOMAIN: 'domain',
  UTIL: 'util',
  STYLES: 'styles',
})

const ZONE_PREFIXES = Object.freeze([
  { prefix: 'apps/web/src/main.', zone: ZONE.ENTRY },
  { prefix: 'apps/web/src/App.', zone: ZONE.ENTRY },
  { prefix: 'apps/web/src/views/', zone: ZONE.VIEWS },
  { prefix: 'apps/web/src/components/', zone: ZONE.COMPONENTS },
  { prefix: 'apps/web/src/store/', zone: ZONE.STORE },
  { prefix: 'apps/web/src/api/', zone: ZONE.API },
  { prefix: 'apps/web/src/domain/', zone: ZONE.DOMAIN },
  { prefix: 'apps/web/src/util/', zone: ZONE.UTIL },
  { prefix: 'apps/web/src/styles/', zone: ZONE.STYLES },
])

const ALLOWED_DEPENDENCIES = Object.freeze({
  [ZONE.ENTRY]: [ZONE.VIEWS, ZONE.COMPONENTS, ZONE.STORE, ZONE.API, ZONE.DOMAIN, ZONE.UTIL, ZONE.STYLES],
  [ZONE.VIEWS]: [ZONE.COMPONENTS, ZONE.STORE, ZONE.API, ZONE.DOMAIN, ZONE.UTIL, ZONE.STYLES],
  [ZONE.COMPONENTS]: [ZONE.DOMAIN, ZONE.UTIL, ZONE.STYLES],
  [ZONE.STORE]: [ZONE.API, ZONE.DOMAIN, ZONE.UTIL],
  [ZONE.API]: [ZONE.DOMAIN, ZONE.UTIL],
  [ZONE.DOMAIN]: [ZONE.UTIL],
  [ZONE.UTIL]: [],
  [ZONE.STYLES]: [ZONE.DOMAIN],
})

const TSX_ALLOWED_ZONES = new Set([
  ZONE.ENTRY,
  ZONE.VIEWS,
  ZONE.COMPONENTS,
])

function classifyZone(rel) {
  for (const item of ZONE_PREFIXES) {
    if (rel.startsWith(item.prefix)) {
      return item.zone
    }
  }
  return null
}

module.exports = {
  ALLOWED_DEPENDENCIES,
  TSX_ALLOWED_ZONES,
  ZONE,
  classifyZone,
}
