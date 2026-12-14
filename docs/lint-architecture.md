# EasyRSS 工程架构与 Lint 门禁规范（迁移自 `carlye0304/careera`）

> 本规范定义了 EasyRSS 全仓 TypeScript Monorepo 的目录分层规划、依赖方向矩阵（DAG）、短命名与文件复杂度红线，以及从 [`carlye0304/careera`](https://github.com/carlye0304/careera) 全量迁移并适配的 **56 条 `easy-rss/*` 自定义 ESLint 规则** + `@typescript-eslint` + `eslint-plugin-unicorn` + `knip` 死代码门禁。所有规则统一按 **`error` 级、零基线（`forbidBaseline: true`）** 强制执行。

---

## 1. Monorepo 目录规划（pnpm workspaces）

```text
.
├── packages/
│   └── shared/                 # @easy-rss/shared：前后端共享领域原语、常量枚举、Zod 协议模型（纯叶子包，零 web/server/IO 依赖）
│       ├── src/
│       │   ├── domain/         # 跨端共用纯领域标识与冻结枚举（Anchor / VIEW_MODE / THEME_MODE / SRS_GRADE 等）
│       │   ├── health.ts       # 共享接口 Zod Schema 与推断类型
│       │   └── index.ts        # 唯一公开导出入口
│       └── test/
├── apps/
│   ├── server/                 # @easy-rss/server：Node.js + Hono + better-sqlite3 + Zod 单一中心后端
│   │   ├── src/
│   │   │   ├── config/         # 环境变量唯一出口（env.ts，Zod 严格有界解析）
│   │   │   ├── infra/          # SQLite 单一出口（db.ts）、统一结构化日志（logger.ts）、应用错误原语（errors.ts）
│   │   │   ├── gateway/        # 外部第三方协议网关（FreshRSS Basic/GReader、OpenAI/DeepSeek、翻译/词典，强制超时信号）
│   │   │   ├── domains/        # 四大核心业务域（严格 DDD 三层隔离，域间单向无环）
│   │   │   │   ├── feeds/      #   RSS 订阅源与文章同步域：{domain, application, infrastructure}/
│   │   │   │   ├── ai/         #   AI 格式清洗、双语翻译、语境分词查词域：{domain, application, infrastructure}/
│   │   │   │   ├── cards/      #   Anki 句子间隔重复（FSRS/SM-2）域：{domain, application, infrastructure}/
│   │   │   │   └── boards/     #   MarginNote 跨篇摘录与脑图画布域：{domain, application, infrastructure}/
│   │   │   ├── flows/          # （可选）跨业务域用例组合与事务流（只进不出）
│   │   │   ├── routes/         # Hono HTTP 路由层（仅调用 flows / domains/*/application，严禁直连 infrastructure 或 db）
│   │   │   ├── app.ts          # Hono 实例、路由挂载与统一错误转换
│   │   │   └── index.ts        # HTTP 进程启动与优雅停机入口
│   │   └── test/
│   └── web/                    # @easy-rss/web：React 19 + Vite 6 + Tailwind CSS v4 + Lucide + PWA + Capacitor 跨端前端
│       ├── public/
│       │   └── manifest.webmanifest  # PWA 独立窗口配置
│       ├── capacitor.config.ts       # iOS / iPadOS / Android 原生壳预留配置
│       ├── src/
│       │   ├── domain/         # 前端纯业务计算与状态规则（.ts only，零 React/DOM/网络/时钟依赖）
│       │   ├── util/           # 宿主平台薄适配工具（.ts only，如 Capacitor 平台探测）
│       │   ├── api/            # 后端 HTTP 客户端与 Zod 响应校验出口（.ts only）
│       │   ├── store/          # 响应式前端状态层（.ts only，禁引 views/components，禁直调 fetch/document）
│       │   ├── components/     # 可复用纯展示与交互组件（.tsx，严禁导入 store/ 与 api/，严禁直调 fetch）
│       │   ├── views/          # 顶层模式画面与布局容器（.tsx，连接 store/api/domain 并向 components 传 props）
│       │   ├── styles/         # Apple HIG 排版与 Light / Sepia / Dark 视觉 CSS Tokens
│       │   ├── App.tsx         # 根组件
│       │   └── main.tsx        # 浏览器挂载入口
│       └── test/
├── scripts/
│   ├── eslint-config/          # ESLint 9 Flat Config 分层组装（plugin.js / shared.js / web.js / server.js）
│   └── eslint-rules/           # 56 条迁移自 careera 的自定义 AST / Type-Aware 规则实现
├── e2e/                        # Playwright 全链路端到端测试
├── eslint.config.js            # ESLint 9 根配置
└── knip.config.js              # Knip 全仓死代码/无用导出/无用依赖检测配置
```

---

## 2. 三大工程红线（前后端工程师必读）

### 2.1 短命名与直白命名红线（零基线）
- **标识符与字段长度上限**（`easy-rss/name-limit` + `easy-rss/prop-name-limit`）：
  - 所有变量、函数、类成员、导入别名、普通对象属性键、TypeScript `interface`/`type` 字段名：**最多 3 个单词、最多 15 个字符**（`forbidBaseline: true`，且禁止通过 `[CONST_KEY]` 计算属性名绕过）。
- **禁止空洞抽象词与半截生造缩写**（`easy-rss/plain-naming`）：
  - 文件路径与标识符严禁使用 `manager`、`helper`、`helpers`、`processor`、`orchestrator`、`coordinator`、`wrapper`、`dto`、`vo`、`po`、`bo`、`dao`、`impl`、`usecase`、`presenter`、`mediator` 等空泛词，以及 `cfg`、`mgr`、`proc`、`cb`、`stat`、`avail`、`norm`、`conv` 等晦涩截断缩写。
- **内部函数下划线可见性**（`easy-rss/internal-underscore` + `easy-rss/exports-first`）：
  - 模块内未 `export` 的辅助函数必须以 `_` 开头（如 `function _parseRow()`），且沉在公开导出函数下方（报纸倒金字塔顺序）；
  - 所有 `export` 导出的函数/方法严禁以 `_` 开头；
  - `.tsx` 文件中仅允许未导出的文件内局部 React 组件（PascalCase 且包含 JSX）和局部 Hook（`useXxx`）不加 `_`，以兼容 React Hook 规范与 `knip` 无用导出检查。

### 2.2 文件、目录与复杂度硬上限
| 维度 | 规则 | 硬上限 | 说明 |
|---|---|---|---|
| 单文件总行数 | `max-lines` | **≤ 300 行** | 含空行与注释，不豁免；配 `easy-rss/no-line-packing` 严禁压行凑数 |
| 单函数行数 | `max-lines-per-function` | **≤ 50 行** | 含 React TSX 组件函数；超长组件必须拆分为局部子组件或独立组件 |
| 单目录直接文件数 | `easy-rss/max-files-per-dir` | **≤ 10 个** | 不含隐藏文件；超过 10 个文件必须按业务子职责划分子目录 |
| 单文件外部导入数 | `easy-rss/max-imports` | **≤ 12 个** | 按去重模块路径计，防止上帝模块耦合过多依赖 |
| 函数参数个数 | `max-params` | **≤ 5 个** | 多参数优先收敛为具名语义对象 |
| 圈复杂度 | `complexity` | **≤ 10**（`domain/` **≤ 8**） | 配合 `easy-rss/prefer-early-return` 与 `no-else-return` 拉平分支 |
| 条件嵌套深度 | `easy-rss/max-condition-depth` | **≤ 3 层** | `if` / `switch` / 三元运算符嵌套上限（另禁嵌套三元 `no-nested-ternary`） |
| 回调嵌套深度 | `easy-rss/max-callback-depth` | **≤ 3 层** | 鼓励提取具名函数或使用 `async/await` |

### 2.3 单向目录依赖边界（DAG）与路径别名
- **路径别名（`easy-rss/no-deep-relative-import`）**：
  - 严禁跨 workspace 子包写相对路径（如 `../../../packages/shared/...`），跨包统一走 `@easy-rss/shared`；
  - 同包内严禁出现 `≥ 3` 层 `..`（如 `../../../`），统一使用 `@/` 别名（映射至当前包的 `src/`）；`test/` 引用 `src/` 强制使用 `@/`。
- **前端分层矩阵（`apps/web/src/`）**：
  - `entry (main.tsx, App.tsx)` → `views` → `components` / `store` / `api` / `domain` / `util` / `styles`
  - **`components/` 红线**：只允许依赖 `components`、`domain`、`util`、`styles`（及 `@easy-rss/shared`）；**严禁导入 `store/` 或 `api/`，严禁直接调用 `fetch`**。
  - **`store/` 红线**：只允许依赖 `api`、`domain`、`util`；严禁导入 `views/`、`components/`，严禁直调 `fetch` 或 `document.*`。
  - **`domain/` 红线**：纯 `.ts`，零 React/Lucide/Capacitor 依赖，零 `window`/`document`/`localStorage`/`fetch`/`console`/`Date.now()`/`Math.random()`，零模块顶层可变状态。
- **后端分层矩阵（`apps/server/src/`）**：
  - 顶层单向链：`entry (index.ts, app.ts)` → `routes` → `flows` → `domains` → `gateway` → `infra` → `config` → `util`
  - **`routes/` 红线**：只能通过 `flows/` 或 `domains/<d>/application/` 调用业务能力；**严禁直连 `domains/<d>/infrastructure/`、严禁直连 `gateway/`、严禁调用 `db()`、严禁直调私有 `domain/` 函数**。
  - **业务域内部三层**：`application` → `domain` + `infrastructure`；`infrastructure` → `domain`；`domain` 零外部框架与 IO 依赖。
  - **四大业务域无环依赖（`ALLOWED_DOMAIN_DEPS`）**：
    - `feeds` → `[]`
    - `ai` → `['feeds']`
    - `cards` → `['feeds', 'ai']`
    - `boards` → `['feeds', 'cards']`
    - 跨域严禁 `application -> application` 或跨域直连 `infrastructure` / 私有 `domain`（跨域共享只读枚举放 `@easy-rss/shared` 或 `domains/<d>/domain/published/`，跨域流程编排上提到 `routes/` 或 `flows/`）。
  - **单一出口红线**：
    - SQLite `better-sqlite3` 仅允许 `apps/server/src/infra/db.ts` 实例化；
    - `process.env` 仅允许 `apps/server/src/config/` 读取；
    - 后端全面禁用 `console.*`，统一使用 `@/infra/logger` 的 `log.info / log.warn / log.error`；
    - 所有出站 `fetch()` 必须显式传入 `{ signal }`（如 `AbortSignal.timeout(...)`）。

---

## 3. 全量迁移自 `careera` 的自定义 ESLint 规则清单（56 条）

### 3.1 通用命名、结构、类型与整洁规则（`scripts/eslint-rules/common/`，24 条）
| 规则名 (`easy-rss/*`) | 源 `careera` 规则 | 作用与本项目适配说明 |
|---|---|---|
| `name-limit` | `careera/name-limit` | 标识符 ≤ 3 词、≤ 15 字符，`forbidBaseline: true`；适配豁免 React 19 官方原生超长 Hook 名（如 `useSyncExternalStore`） |
| `prop-name-limit` | `careera/prop-name-limit` | 对象属性与 TS 字段名 ≤ 3 词、≤ 15 字符，`forbidBaseline: true`，封堵常量计算属性名绕过 |
| `plain-naming` | `careera/plain-naming` | 禁用空泛架构词（`dto`/`manager`/`helper`/`impl` 等）与截断缩写；适配 `apps/{server,web}/src` 与 `packages/shared/src` 路径检查 |
| `max-files-per-dir` | `careera/max-files-per-dir` | 单目录直接文件数 ≤ 10；适配 `.tsx`/`.jsx` 首文件单次报告去重 |
| `max-condition-depth` | `careera/max-condition-depth` | 条件嵌套深度 ≤ 3 层 |
| `max-callback-depth` | `careera/max-callback-depth` | 函数回调嵌套深度 ≤ 3 层 |
| `no-deep-relative-import` | `careera/no-deep-relative-import` | 禁止 `≥ 3` 层 `..` 相对导入与跨 workspace 相对导入，自动修复为 `@/` 或提示改用 `@easy-rss/shared` |
| `domain-no-infra-leak` | `careera/domain-no-infra-leak` | 禁止 `apps/web/src/domain/`、`apps/server/src/domains/*/domain/`、`packages/shared/src/` 导出名混入 `cache`/`http`/`sql`/`sqlite`/`token` 等基建词 |
| `domain-no-system-clock` | `careera/domain-no-system-clock` | 禁止领域层直接调用 `Date.now()` / `new Date()`，要求显式传入时间戳保证 FSRS/领域纯函数确定性可测 |
| `export-public-types` | `careera/export-public-types` | 公开导出的函数/接口/类型签名引用的本文件局部类型必须同步 `export` |
| `internal-underscore` | `careera/internal-underscore` | 未导出函数强制 `_` 前缀，导出函数严禁 `_` 前缀；针对 `.tsx` 适配文件内局部 PascalCase JSX 子组件与局部 `use*` Hook |
| `no-magic-values` | `careera/no-magic-values` | 函数体内禁用魔数与魔法字符串（顶层常量、日志、Error 文案除外）；适配豁免 TSX `JSXAttribute` 直接字面量属性（如 `className`、`size={18}`），保留 JSX 逻辑表达式内的魔数拦截 |
| `no-inline-string-union` | `careera/no-inline-string-union` | 禁止手写 `'a' \| 'b'` 内联字符串联合，强制 `Object.freeze({ ... } as const)` 派生类型 |
| `prefer-early-return` | `careera/prefer-early-return` | 强制 Guard Clause 提前返回/跳过，禁止把重逻辑深包在无 `else` 的 `if` 块中 |
| `no-mid-file-import` | `careera/no-mid-file-import` | 所有 `import` 语句必须集中在文件最顶部 |
| `no-line-packing` | `careera/no-line-packing` | 禁止多行对象同行挤多个属性、单行超 4 属性对象或同行多条语句（封堵压行绕过 `max-lines`） |
| `no-enum-branch-cascade` | `careera/no-enum-branch-cascade` | 禁止同一变量连续 `≥ 3` 次等值/不等值链式判断，引导改用 `Set.has()` 或映射表 |
| `no-handrolled-format-check` | `careera/no-handrolled-format-check` | 禁止 `Date.parse`、手算 `+8h` 毫秒偏移、`toISOString().slice(0, 10)` 及手写 ASCII 区间判断；关闭 `forbidRegex` 以合理支持 RSS HTML 清洗与英文句子/单词分词 |
| `no-promise-executor-try-catch` | `careera/no-promise-executor-try-catch` | 禁止 `new Promise` 执行器内只为调 `reject` 的冗余 `try/catch` |
| `no-recursive-json-type` | `careera/no-recursive-json-type` | 禁止手写泛递归 JSON 字典类型与宽泛的 `z.json()` |
| `no-runtime-typeof` | `careera/no-runtime-typeof` | 禁止业务层手写运行时 `typeof` 校验，外部输入统一用 Zod schema（放行 `window`/`document`/`navigator`/`process` 宿主探测） |
| `no-unknown-public-api` | `careera/no-unknown-public-api` | 公开导出 API 签名严禁泄漏 `unknown`（仅 `api/` 与 `infra/{errors,logger}.ts` 边界层允许 `return-only` 收窄入参） |
| `return-shape` | `careera/return-shape` | Type-Aware 规则：返回超过 3 个字段或跨 2 行的对象字面量时，函数必须显式声明具名返回类型 |
| `strict-eslint-disable` | `careera/strict-eslint-disable` | 含不可屏蔽的 `strictDisableProcessor`：禁止全量 `eslint-disable`，必须附 `-- 原因`，且严禁禁用命名/行数/分层/单一出口红线规则 |

### 3.2 注释质量规则（`scripts/eslint-rules/comments/`，2 条）
| 规则名 (`easy-rss/*`) | 源 `careera` 规则 | 作用说明 |
|---|---|---|
| `no-filler-comments` | `careera/no-filler-comments` | 禁用“文件作用：”模板、纯桶文件废话、派生枚举类型赘述、重复注释与“1. 2. 3.”流水账复述 |
| `plain-chinese-comments` | `careera/plain-chinese-comments` | 禁用晦涩黑话（如“回源”“收口”“契约”“兜底”“透传”“幂等重放”“落库”等），并在视图/组件层拦截技术管道词堆砌 |

### 3.3 前端与共享包分层边界规则（`layer-boundary/`、`web/`、`shared-pkg/`，8 条）
| 规则名 (`easy-rss/*`) | 源 `careera` 规则 | 作用与适配说明 |
|---|---|---|
| `layer-boundary` | `careera/layer-boundary` | 适配 `apps/web/src/` 八层单向矩阵，强制 `views -> components/store/api/domain`，`components` 严禁依赖 `store`/`api`，纯逻辑层禁混 `.tsx`，前端禁引后端包 |
| `domain-boundary` | `careera/domain-boundary` | 适配 Web 前端：强制 `apps/web/src/domain/` 零 React/Lucide/Capacitor 导入、零浏览器 DOM/Storage/Fetch/Console 调用、零顶层可变状态 |
| `component-no-api-call` | `careera/component-no-api-call` | 强制 `components/` 零 `api/` 与 `store/` 导入，并禁止 `components/` 与 `views/` 直接调用 `fetch()` / `XMLHttpRequest` |
| `store-boundary` | `careera/store-boundary` | 强制 `apps/web/src/store/` 不直接调用 `fetch()` / `XMLHttpRequest`，不直接操作 `document.*` |
| `exports-first` | `careera/exports-first` | 公开导出函数必须排在私有 `_` 辅助函数之前 |
| `max-imports` | `careera/max-imports` | 单文件去重导入模块数 ≤ 12 |
| `no-instructional-copy` | `careera/server-no-ui-copy` + `interaction-design.md` §4.5 | 落地「零说明文字」产品铁律：拦截前端 JSXText 与非 `aria-*` 属性中的操作引导、确认弹窗与空态废话文案 |
| `shared-boundary` | 新增（对称扩展 `domain-boundary`） | 守护 `packages/shared/src/` 绝对纯叶子地位：禁止引用 `apps/web`、`apps/server`、React、Hono、SQLite、Node IO 或宿主全局变量 |

### 3.4 后端 DDD 分层、无环与安全门禁规则（`scripts/eslint-rules/server/`，22 条）
| 规则名 (`easy-rss/*`) | 源 `careera` 规则 | 作用与适配说明 |
|---|---|---|
| `server-layer-boundary` | `careera/server-layer-boundary` | 适配 `apps/server/src/` 顶层 DAG、四大业务域 `{feeds,ai,cards,boards}` 无环方向、域内三层隔离、`domain/published` 纯度，禁止 `routes` 直连 `infrastructure`/`gateway`/私有 `domain` 函数 |
| `server-domain-boundary` | `careera/server-domain-boundary` | 强制 `apps/server/src/domains/*/domain/` 不导入 `better-sqlite3`/`hono`/`lru-cache`/`node:fs` 等基建包及上层目录 |
| `server-domain-no-cycle` | `careera/server-domain-no-cycle` | 升级覆盖全仓三大子包（`apps/server/src`、`apps/web/src`、`packages/shared/src`），零容忍任何静态/类型循环依赖 |
| `server-domain-no-wire-shape` | `careera/server-domain-no-wire-shape` | 禁止 `domains/*/{domain,application}` 与 `flows/` 混入 `snake_case` 表列/外部协议字段或 `*Response`/`*Wire` 导出名 |
| `server-db-exit` | `careera/server-db-exit` | 由 Prisma 适配为 `better-sqlite3`：仅 `apps/server/src/infra/db.ts` 可运行时导入 `better-sqlite3`；禁止 `routes`/`flows`/`application` 直接调用 `db()` 查库 |
| `server-env-exit` | `careera/server-env-exit` | 仅允许 `apps/server/src/config/` 读取 `process.env` |
| `server-http-timeout` | `careera/server-http-timeout` | 强制后端所有出站 `fetch()` 显式传入含 `signal` 的超时配置，并拦截跨 realm 不安全的 `instanceof Error` 超时判断 |
| `server-app-no-cache` | `careera/server-app-no-cache` | 禁止 `routes/`、`flows/` 与 `application/` 私藏进程内缓存（`LRUCache`、`WeakMap`、顶层可变 `Map`/`Set`），缓存统一归入 `infrastructure/` |
| `server-bounded-lru-cache` | `careera/server-bounded-lru-cache` | 任何 `new LRUCache()` 必须显式配置 `max`/`maxSize` 与 `ttl` |
| `server-bounded-request-schema` | `careera/server-bounded-request-schema` | `routes/` 与 `config/` 中的 Zod `z.string()`、`z.array()`、分页参数与必填 `*Id` 字段必须声明明确上下界与 `.trim()` |
| `server-strict-request-schema` | `careera/server-strict-request-schema` | `routes/` 接口入参必须使用 `z.strictObject()`，禁止宽松 `z.object()`、`z.preprocess()`、`z.coerce.*` 或 `.catch()` |
| `server-no-class` | `careera/server-no-class` | 后端禁用 OOP `class`（仅 `Error` 子类豁免），统一使用纯数据结构 + 顶层函数 |
| `server-no-deps-di` | `careera/server-no-deps-di` | 禁止业务函数携带仅服务单测的 `*Deps` / `DEFAULT_DEPS` / `overrides` 依赖注入袋 |
| `server-no-logger-di` | `careera/server-no-logger-di` | 禁止通过函数参数或接口字段注入 `logger`，统一直接调用 `@/infra/logger` |
| `server-no-detached-async` | `careera/server-no-detached-async` | 禁止业务域与路由层私自导入 `node:async_hooks` 或调用 `setImmediate` 脱离请求生命周期 |
| `server-no-domain-barrel` | `careera/server-no-domain-barrel` | 禁止在 `domains/<domain>/index.ts` 创建跨层汇总桶文件 |
| `server-no-dto-function` | `careera/server-no-dto-function` | 禁止领域与应用层导出的数据类型中夹带函数或延迟回调成员 |
| `server-no-identity-mapper` | `careera/server-no-identity-mapper` | Type-Aware 规则：拦截无任何转换且类型已直接兼容的逐字段同名搬运函数 |
| `server-no-raw-zod-enum` | `careera/server-no-raw-zod-enum` | 禁止 `z.enum([...])` 与 `z.literal(...)` 手写裸字符串/数字字面量，强制引用冻结常量枚举 |
| `server-no-store-port-interface` | `careera/server-no-store-port-interface` | 禁止在 `application/` 声明 Java 式带方法签名的单实现 `*Port` / `*Repository` 接口样板 |
| `server-no-thin-wrapper` | `careera/server-no-thin-wrapper` | 禁止无状态单方法闭包工厂、同文件无加工薄转发导出函数及业务域函数桥接对象 |
| `server-types-boundary` | `careera/server-types-boundary` | `apps/server/src/types/` 仅允许存放外部包的 `.d.ts` 声明补丁，严禁 `declare global`、内部路径模块声明或运行时代码 |

---

## 4. 合理跳过的 `careera` 专属规则清单与原因

以下 `careera` 规则因强绑定微信小程序原生运行时、Prisma ORM、腾讯云/Hatchet 云函数框架或招聘业务字段，在本项目（React 19 Web/PWA/Capacitor + Hono + `better-sqlite3`）中不适用而跳过（其中具备等价工程思想的均已在第 3 节完成适配迁移）：

| 类别 | 跳过的 `careera` 规则 | 跳过原因 |
|---|---|---|
| **微信小程序宿主 / MobX / 分包页面专属** | `miniprogram-io-exit`, `miniprogram-no-directory-import`, `miniprogram-no-legacy-file-url`, `miniprogram-npm-import`, `miniprogram-page-layer-boundary`, `miniprogram-router-exit`, `miniprogram-store-exit`, `miniprogram-string-exit`, `mobx-best-practices`, `no-private-call-chain`, `common-boundary`, `component-boundary`, `router-boundary`, `services-layer-boundary`, `util-boundary`, `util-common-boundary`, `page-boundary`, `page-flow-boundary`, `page-flow-no-callback-bag`, `page-max-members`, `page-model-no-mutable-state`, `page-no-copy-snapshot`, `page-no-direct-tracking`, `page-no-factory`, `page-no-god-host`, `page-no-same-module-roundtrip`, `page-no-single-field-state`, `page-no-state-promise`, `page-no-thin-wrapper`, `page-require-comments`, `page-section-order`, `page-timer-cleanup`, `page-use-login-modal`, `page-use-runtime-guard` | 强耦合微信小程序 `Page({})` / `Component({})`、`wx.*` API、`miniprogram_npm`、`mobx-miniprogram` 与分包配置；前端核心分层与组件纯度已由 `easy-rss/layer-boundary`、`domain-boundary`、`store-boundary`、`component-no-api-call` 与 `max-lines-per-function ≤ 50` 完整接管 |
| **小程序 RPC 接口目录专属** | `api-barrel-only`, `api-domain-layout`, `api-dto-only`, `api-failure-contract`, `api-no-raw-session-guard`, `api-pipeline-order`, `api-single-endpoint`, `api-strict-io` | 强绑定 `careera` 小程序 `miniprogram/services/api/<domain>/{req,resp,model}` 微信云函数调用客户端模板 |
| **Prisma ORM 专属** | `server-prisma-bounded-query`, `server-prisma-explicit-select`, `server-prisma-no-blind-refetch`, `server-domain-table-ownership`, `server-safe-raw-sql`, `server-no-io-in-tx` | 针对 `@prisma/client` AST 调用链（`findMany`/`select`/`$queryRaw`）设计；本项目使用 `better-sqlite3`，已通过适配后的 `easy-rss/server-db-exit` 与 `server-layer-boundary` 严格隔离 SQLite 访问 |
| **云函数 `functions/*/pipeline.ts` 与 Hatchet / 微信支付专属** | `server-function-entry`, `server-function-pipeline`, `server-handler-boundary`, `server-pipeline-order`, `server-pipeline-unused-input`, `server-pipeline-unused-load`, `server-no-cross-function-import`, `server-direct-usecase`, `server-no-inline-assembly`, `server-no-outcome-proxy`, `server-route-boundary`, `server-task-boundary`, `server-config-exit`, `server-dim-cache-exit`, `server-logger-exit`, `server-metrics-exit`, `server-outbound-exit`, `server-redact-pii-ops`, `server-session-secret-exit`, `server-upload-key-exit`, `server-user-view-exit`, `server-wechat-exit`, `server-jest-only`, `server-jest-mock-order` | 强绑定 `careera` 自研 `server-node/functions/` 云函数管线、`@chadanland/*` 内部私有包、COS 对象存储、微信虚拟支付、Hatchet Worker 与 Jest（本项目统一使用 Hono 标准路由 + Vitest） |
| **`careera` 内部异常语法糖与招聘业务专属** | `job-code-source-exit`, `no-server-rule-in-frontend`, `server-enum-location`, `server-no-custom-error`, `server-no-error-union`, `server-no-inline-error`, `server-no-legacy-version`, `server-no-raw-error-code`, `server-no-raw-throw`, `server-no-ui-copy`, `server-unique-error-code` | 强绑定 `careera` 飞书职位编号（`job_code`）、会员续费规则与 `shared/kernel/errors/{biz,sys}-error.ts` 专属错码体系；UI 零文案门禁已升级为更严格的 `easy-rss/no-instructional-copy` |

---

## 5. 全仓质量门禁命令

在仓库根目录执行以下命令，提交或合并前必须全部 **0 errors、0 warnings**：

```bash
pnpm lint        # ESLint 9 全仓检查（--max-warnings 0，含 56 条 easy-rss/* 规则 + @typescript-eslint + unicorn）
pnpm typecheck   # 全仓 TypeScript 5.9 严格类型检查（packages/shared + apps/server + apps/web + e2e）
pnpm knip        # 全仓无用文件、无用导出、无用依赖检测
pnpm test        # 全仓 Vitest 单元测试
pnpm build       # 全仓生产构建（shared + server tsup + web vite）
```
