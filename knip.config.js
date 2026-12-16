'use strict'

/**
 * 全仓 Knip 死代码与无用依赖检测配置（覆盖根工作区、packages/shared、apps/server、apps/web）：
 * 开启 ignoreExportsUsedInFile 以兼容 easy-rss/export-public-types 对同文件公开签名类型的导出要求。
 */

module.exports = {
  ignoreExportsUsedInFile: true,
  workspaces: {
    '.': {
      project: [
        'scripts/**/*.js',
        'e2e/**/*.ts',
      ],
    },
    'packages/shared': {
      project: [
        'src/**/*.ts',
        'test/**/*.ts',
      ],
      paths: {
        '@/*': ['src/*'],
      },
    },
    'apps/server': {
      project: [
        'src/**/*.ts',
        'test/**/*.ts',
      ],
      paths: {
        '@/*': ['src/*'],
        '@easy-rss/shared': ['../../packages/shared/src/index.ts'],
      },
    },
    'apps/web': {
      entry: [
        'src/main.tsx',
      ],
      project: [
        'src/**/*.{ts,tsx,css}',
        'test/**/*.{ts,tsx}',
      ],
      paths: {
        '@/*': ['src/*'],
        '@easy-rss/shared': ['../../packages/shared/src/index.ts'],
      },
    },
  },
}
