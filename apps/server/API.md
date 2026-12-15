# EasyRSS 后端 API（`/api/*`，JSON）

所有请求/响应类型都在 `@easy-rss/shared` 中有同名 Zod schema，前端直接 `schema.parse(await res.json())`。
错误统一为 `ApiError { code, message }`（`apiErrorSchema`）：400 `BAD_INPUT`（含 Zod 校验失败）、404 `NOT_FOUND`、502 `UPSTREAM_FAIL / AUTH_FAIL`、500 `INTERNAL_ERROR`。

| 方法 | 路径 | 请求（schema） | 响应（schema） | 说明 |
|---|---|---|---|---|
| GET | `/api/health` | — | `healthSchema` | SQLite 探活 |
| GET | `/api/feeds` | — | `feedListSchema` | 订阅源（含来源色 `color`、本地未读数）+ 总未读 + 星标数 + `lastSync` |
| POST | `/api/feeds/sync` | — | `syncResSchema` | 立即同步 FreshRSS；未配置/认证失败时 `ok=false` + `error`（HTTP 200） |
| GET | `/api/feeds/config` | — | `rssConfigSchema` | 脱敏：只回 `hasPass/hasApiPass`，绝不回明文 |
| POST | `/api/feeds/config` | `rssInputSchema` | `rssConfigSchema` | 保存后立即同步；`lastError === ''` 即连接成功。省略 `pass/apiPass` = 保留原值；填 `apiPass` 自动切到 GReader 模式 |
| GET | `/api/articles?feedId=&scope=unread\|all\|starred&q=&limit=` | `artQuerySchema` | `artListSchema` | 默认 `scope=all`、`limit=200`，按 `pubAt` 倒序 |
| GET | `/api/articles/:id` | — | `artDetailSchema` | `raw`（原版段落）+ `paras`（清洗段落，有 LLM 缓存用缓存，否则本地即时清洗）+ `pid/sid` + `words`（词学习状态）+ `excerpts`（摘录荧光）+ `cards`（已制卡句）+ `readPos` |
| PATCH | `/api/articles/:id` | `artPatchSchema` | `articleSchema` | `read / starred / cleanOn / readPos{pid,ratio}`；已读/星标本地持久化并尽力回写 FreshRSS |
| POST | `/api/ai/clean` | `cleanInSchema` | `cleanOutSchema` | LLM 清洗（未配置或失败 → 本地确定性清洗），结果写缓存；`force` 强制重洗 |
| POST | `/api/ai/translate` | `transInSchema` | `transOutSchema` | `{articleId, pids?}` 按段落+句子返回译文；或 `{text}` 单段翻译 |
| POST | `/api/ai/lookup` | `lookupInSchema` | `lookupResSchema` | `{word, sentence?}` 或 `{word, articleId, sid}`；返回词形/音标/词性/语境释义/整句译文/`cardId`/`state`，并记一次 `looked` |
| GET | `/api/cards?due=1&limit=&boardId=&feedId=` | `cardQuerySchema` | `cardListSchema` | `due=1` 只返回到期队列（新卡每日上限 20）；附 `dueCount/doneToday/newToday/total/nextDueAt`；每卡带 `next`（4 档间隔标签）。`boardId`（可写 `current`）= 学习集卡组：画板节点转成的卡 + 学习集文章制出的卡；`feedId` = 该订阅源文章制出的卡；两者都给时 `boardId` 优先。给了卡组时 `dueCount/total/nextDueAt` 按卡组算，`doneToday/newToday` 仍按全部卡 |
| POST | `/api/cards` | `cardInSchema` | `cardSavedSchema` | `{articleId, sid, word?}` 1-Tap 句子制卡；同文章同 `sid` 自动合并目标词（`merged=true`） |
| GET | `/api/cards/:id` | — | `cardSchema` | 单卡 |
| POST | `/api/cards/:id/review` | `reviewInSchema` | `reviewOutSchema` | `grade: again\|hard\|good\|easy`；复习记录同时存评分前的调度状态 |
| POST | `/api/cards/:id/undo` | — | `reviewOutSchema` | 撤销该卡最近一次评分：恢复评分前 `srs` 并删掉那条复习记录（`doneToday` 随之回退）；没有可撤销的记录 → 400 |
| GET | `/api/cards/:id/context` | — | `cardPeekSchema` | 复习原地预览语境：`{ before, sentence, after, title, feedTitle, color }`，原句前后各一段（跳过空段）；文章已不在库里时 `before/after` 为空 |
| DELETE | `/api/cards/:id` | — | `cardDropSchema` | 删卡（`card=null`） |
| DELETE | `/api/cards/:id/targets/:lemma` | — | `cardDropSchema` | 移除单个目标词；删完最后一个则删卡 |
| GET | `/api/boards` | — | `boardListSchema` | 首次自动建默认画板；`currentId` = prefs.boardId 或最近画板；每个画板带 `artCount` 与书架封面用的 `previewArts`（前 3 篇 `{id,title,color}`） |
| POST | `/api/boards` | `boardInSchema` | `boardSchema` | 新建并设为当前画板（name 可空，首条摘录自动命名） |
| GET | `/api/boards/:id` | — | `boardViewSchema` | `{board, nodes, edges, articles}`；`articles` = 学习集文章（按收入顺序，`count` = 该文在本画板的摘录数，含合并进其他卡片的 `extras`） |
| PATCH | `/api/boards/:id` | `boardEditSchema` | `boardSchema` | 改名/改色 |
| POST | `/api/boards/:id/articles` | `artInSchema` | `boardViewSchema` | `{articleId}` 收入学习集（已收入则保持原顺序）；文章不存在 → 404 |
| DELETE | `/api/boards/:id/articles/:articleId` | — | `boardViewSchema` | 移出学习集，已有摘录节点全部保留 |
| POST | `/api/boards/:id/nodes` | `nodeInSchema` | `nodeSavedSchema` | 带 `anchor` = 摘录（后端补全原句/来源/色，并自动把文章收入学习集）；不带 = 主题节点；有 `parentId` 挂到父节点第 `sortOrder` 位（默认末尾）并整树重排；可带 `cardTitle/note/tagColor/isFrame`；无坐标且无父节点进收件区 |
| PATCH | `/api/boards/:id/nodes/:nodeId` | `nodeEditSchema` | `mapNodeSchema` | 文本/摘要/颜色/坐标/inbox/`cardTitle/note/tagColor/collapsed/isFrame`；给 `parentId`（`null` = 根）或 `sortOrder` 等同 move；改层级/折叠/框架会整树重排（其他节点坐标请重新 GET 画板） |
| POST | `/api/boards/:id/nodes/:nodeId/move` | `moveInSchema` | `boardViewSchema` | `{parentId: string\|null, index?}` 拖拽成子 / 同级排序 / Tab 降级 / Shift+Tab 升级：防环（移入自身或后代 → 400）、重排新旧兄弟、同步 `child` 边、离开收件区、整树重排 |
| POST | `/api/boards/:id/group` | `groupInSchema` | `boardViewSchema` | `{nodeIds(≥2), title?, isFrame?, tagColor?}` 在首个选中节点的位置新建主题父节点（`cardTitle` 默认 `Group`，`isFrame` 默认 true），选中节点按选择顺序成为其子节点 |
| POST | `/api/boards/:id/merge` | `mergeInSchema` | `boardViewSchema` | `{nodeIds(≥2), targetId?}` 合并到 `targetId`（默认第一个）：被合并节点的 `{text, anchor, title, color}` 及其 `extras` 追加进目标 `extras`，批注拼接，子节点改挂目标，关联边改指目标，然后删除被合并节点 |
| POST | `/api/boards/:id/auto-group` | `autoGroupSchema` | `boardViewSchema` | `{mode: 'article'}` 根上散落的摘录（含收件区）按文章挂进文章框架（`kind=topic, isFrame, sourceId=articleId, color=来源色, cardTitle=文章标题`，已有则复用）；已挂在别的父节点下的摘录不动 |
| DELETE | `/api/boards/:id/nodes/:nodeId` | — | `boardViewSchema` | 级联删边；它的子节点按原位置升到它的父节点下 |
| POST | `/api/boards/:id/nodes/:nodeId/to-card` | — | `nodeCardSchema` | 1-Tap 节点转句子卡 |
| POST | `/api/boards/:id/edges` | `edgeInSchema` | `mapEdgeSchema` | `kind: child\|relation`（默认 child）；`child` 边同时改 `parentId`（排到新兄弟末尾），成环 → 400 |
| DELETE | `/api/boards/:id/edges/:edgeId` | — | `boardViewSchema` | 删 `child` 边 = 子节点变回根节点 |
| POST | `/api/boards/:id/layout` | — | `boardViewSchema` | 按 `parentId + sortOrder` 左→右树状重排；折叠节点的后代不占位置，框架节点四周多留间距；收件区不动 |
| GET | `/api/prefs` | — | `prefsSchema` | 主题/字号/字体/当前画板/已看提示/双语/筛选/上次文章 |
| PATCH | `/api/prefs` | `prefsEditSchema` | `prefsSchema` | 局部更新；`hints` 为追加合并 |

- 画板路径里的 `:id` 可写 `current`，表示 prefs 中的当前画板（不存在时自动建），例如 1-Tap 摘录：`POST /api/boards/current/nodes { anchor: { articleId, pid, sid } }`。
- 层级：`parentId` 是父子关系的准绳，`child` 边与之同步；`sortOrder` 为同级序号（0 起连续）。旧库启动时自动补列，并按旧 `child` 边回填 `parentId`、按创建先后回填 `sortOrder`、把摘录过的文章收入学习集。
- 锚点：`pid = 'p' + hash(段落文本)`，`sid = '<pid>-s<n>'`，原版与清洗版同段同 pid。
- 静态托管：存在 `WEB_DIST`（或 `../web/dist`、`apps/web/dist`）时，非 `/api` 的 GET 走前端静态资源并回退 `index.html`。

## 环境变量

`PORT`（8787）、`DB_PATH`（`./data/easy-rss.db`）、`FRESHRSS_URL`（默认 `https://rss.spiralpuff.com`）、`FRESHRSS_USER`、`FRESHRSS_PASS`（HTTP Basic）、`FRESHRSS_API_PASS`（可选，启用 GReader）、`AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`（OpenAI 兼容）、`WEB_DIST`。
