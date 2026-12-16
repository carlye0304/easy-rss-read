# MarginNote 4 深度对标分析与 EasyRSS 学习工作台升级方案

## 1. MarginNote 4 核心工作流调研与差距对照

围绕用户最关心的三个真实痛点（**多文章快速归组 / 边阅读边整理脑图 / 层级划分**），对照 MarginNote 3/4 官方工作流与 EasyRSS v1 现状，核心差距如下：

| 痛点维度 | MarginNote 4 核心机制 | EasyRSS v1 现状差距 | 本次升级目标 |
|---|---|---|---|
| **多文章快速加到同一个组** | **学习集（Study Set）**作为跨文档容器，顶部多文档标签页（Tabs）快速切换；支持一键收入学习集、按文档自动分组（Auto-Group）、多选一键套框成组（Framework）与合并卡片（Merge）。 | 仅有扁平画板，无「学习集 ↔ 多文章」绑定与标签页切换；想跨 3 篇文章整理只能反复回 265 篇信息流翻找；无多选成组、无合并卡片、无按文章一键归组。 | **学习集多文章标签页 + 1-Tap 收入当前组 + 一键按文章归组 + 多选成组（Framework）与合并卡片（Merge）**。 |
| **边阅读边整理脑图** | 可拖拉比例双栏学习台（文档 \| 脑图/大纲）；支持**脑图 ⇄ 大纲视图双切**；摘录自动挂载到当前焦点父节点下；阅读高亮与脑图节点**双向联动聚焦**；卡片具备「标题 + 多条摘录 + 个人批注 + 色签」。 | 右侧分屏宽度死锁不可拖拉；窄屏硬拍平为无层级单列；无法在大纲视图中整理；点击正文高亮不能反向定位脑图；卡片只有单段纯文本，无标题/批注/合并摘录。 | **可拖拉分屏分隔条（28%–72%）+ 脑图/大纲双视图切换 + 焦点父节点自动上树 + 正文⇄脑图双向定位 + 复合卡片结构（标题/多摘录/批注/色标）**。 |
| **划分不同层级（Hierarchy）** | **三通道极速划层级**：① 拖拽落点语义（拖到目标卡片中部 = 子节点，拖到上/下缘 = 同级兄弟排序）；② 键盘秒级操作（`Tab` 降级、`Shift+Tab` 升级、`Enter` 加同级、`⌘Enter` 加子、`Alt+↑/↓` 移位）；③ 子树折叠/展开（显示折叠数）、分支聚焦（Focus 面包屑）、框架外框（Framework）。 | 仅能拖细小圆环连线，无法拖卡片成子或排兄弟顺序；无 `Tab`/`Shift+Tab` 升降级；无折叠子树与分支聚焦；无框架外框；大纲模式缺失。 | **拖拽三区语义落点（中=子 / 上下缘=兄弟排序）+ `Tab`/`Shift+Tab`/`Enter` 键盘与纯图标升降级 + 子树折叠计数 + 分支聚焦面包屑 + 框架外框样式**。 |

---

## 2. 后端与共享契约升级设计（向后兼容现有 SQLite）

### 2.1 数据表增量迁移（`apps/server/src/infra/schema.ts`）
- 新增 `board_articles(board_id, article_id, added_at, sort_order)`：记录每个学习集（Board）绑定的多篇文章列表；从文章摘录时自动将该文章收入当前学习集。
- `map_nodes` 增量加列（启动自动安全迁移，不丢旧数据）：
  - `parent_id TEXT`（显式树父节点，与 `CHILD` 边保持一致）
  - `sort_order INTEGER NOT NULL DEFAULT 0`（同级兄弟排序）
  - `collapsed INTEGER NOT NULL DEFAULT 0`（是否折叠子树）
  - `card_title TEXT NOT NULL DEFAULT ''`（卡片标题/关键词）
  - `note TEXT NOT NULL DEFAULT ''`（个人批注）
  - `tag_color TEXT NOT NULL DEFAULT ''`（色签分组颜色）
  - `is_frame INTEGER NOT NULL DEFAULT 0`（是否渲染为 MarginNote 框架外框组）
  - `extra_json TEXT NOT NULL DEFAULT '[]'`（合并卡片后保留的多篇跨源摘录数组 `[{ text, anchor, title, color }]`）

### 2.2 新增/增强 API 端点（`/api/boards/*`）
- `POST /api/boards/:id/articles` (`{ articleId }`) / `DELETE /api/boards/:id/articles/:articleId`：1-Tap 将文章加入/移出当前学习集。
- `POST /api/boards/:id/nodes/:nodeId/move` (`{ parentId: string | null, index?: number }`)：拖拽成子、同级排序、`Tab` 降级、`Shift+Tab` 升级的统一原子操作（含环检测 + 兄弟重排）。
- `POST /api/boards/:id/group` (`{ nodeIds, title?, isFrame?, tagColor? }`)：多选节点 1-Tap 成组（自动建父主题或框架外框并嵌套所有选中节点）。
- `POST /api/boards/:id/merge` (`{ nodeIds, targetId? }`)：多选或拖拽合并多张跨篇摘录为一张复合知识卡，保留每条摘录的来源颜色与回跳锚点。
- `POST /api/boards/:id/auto-group` (`{ mode: 'article' }`)：1-Tap 按来源文章自动归组当前画板中的散落节点。
- `PATCH /api/boards/:id/nodes/:nodeId`：扩展支持更新 `cardTitle`、`note`、`tagColor`、`collapsed`、`isFrame`、`parentId`、`sortOrder`。

---

## 3. 前端 MarginNote 级交互与零文案自解释设计

保持 **V1 纸墨人文 + Apple HIG + 零说明文字** 纪律，所有新交互均用视觉形态与手势自解释：
1. **学习集多文章标签条（Study Set Tabs）**：
   - 阅读页顶栏与文章列表行新增纯图标 `FolderPlus`（已收入当前学习集显示实心勾），1 次点击把任意 RSS 文章加入当前学习集；
   - 分屏打开或当前学习集绑定 ≥1 篇文章时，阅读器顶部出现极简纸质文章标签条（每张标签顶部带来源色细条 + 标题 + 摘录数小标），1 次点击在多篇关联文章间瞬切。
2. **可拖拉双栏学习工作台（Document | MindMap / Outline）**：
   - 中缝支持鼠标/触控平滑拖拽调整阅读区与脑图区宽度比例（28%–72%，双击复位 50/50）；
   - 画板顶栏提供视图双切图标：`Network`（树形/框架脑图）⇄ `ListTree`（层次大纲视图，分屏窄宽与移动端都能极速整理层级！），以及 `FolderKanban`（按文章一键归组）、`CheckSquare`（多选开关）、`Plus`（新建主题/框架）。
3. **三通道极速划层级**：
   - **拖拽三区反馈**：拖卡片覆盖目标卡片中部（高亮内框）→ 成为子节点；拖到上/下缘（出现横插线）→ 同级插入排序。
   - **键盘快捷键**：`Tab` 降级、`Shift+Tab` 升级、`Enter` 同级新建、`⌘/Ctrl+Enter` 新建子节点、`Alt+↑/↓` 兄弟换序、`Space` 折叠/展开子树、`F` 聚焦当前分支、`G` 多选成组、`Shift+M` 多选合并。
   - **选中浮动纯图标条 & 多选批量条**：单选提供升级/降级/加子/切框架/聚焦/折叠/编辑/转复习卡/回跳/删除；多选（`Shift+点击` 或画布拉框选或点多选图标）浮现批量条（成组、合并、批量转卡、换色标、删除）。
4. **阅读 ⇄ 脑图双向实时联动**：
   - 脑图选中节点作为「焦点挂载点」时，正文 1-Tap 摘录直接长在该节点子级并自动排好；
   - 在正文点击任意已摘录的荧光高亮句 → 脑图/大纲自动滚动聚焦并脉冲高亮该节点；
   - 在脑图点击卡片来源色签/合并摘录来源点 → 左侧阅读器自动切到对应文章标签页并滚动脉冲定位到原句！
