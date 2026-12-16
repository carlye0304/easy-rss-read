# EasyRSS 交互设计与 Apple HIG 评审报告

## 一、总体评价

# **6.6 / 10**

**一句话结论：视觉设计已经具备精品阅读器的气质，阅读、知识整理、记忆复习的产品方向也很出色，但滚动稳定性、触控手势和误操作保护存在实质性缺陷，目前还不适合长期作为主力学习工具使用。**

| 评审维度 | 评分 | 核心判断 |
|---|---:|---|
| 懒人效率 | 7.5 | 高频操作路径很短，但部分一步操作存在误触和失效 |
| 零说明文字与自解释性 | 6.5 | 视觉克制优秀，部分符号需要用户自行猜测 |
| Apple HIG 阅读体验 | 7.0 | 字体、配色、层级优秀，实际行宽和滚动稳定性拖后腿 |
| MarginNote 脑图与 Anki 闭环 | 6.5 | 产品逻辑成立，跨篇整理和复习操作的可靠性不足 |
| 多端响应式适配 | 5.5 | 桌面完成度较高，iPad 画布与手机手势需要重点修复 |

### 评审依据

已逐张检查全部 7 张截图，核对 `views/`、`components/`、样式、状态管理、相关服务端逻辑及 E2E 报告。另外使用本地前端构建、模拟数据和无头 Chromium，补充验证了阅读中段查词、触摸滑动、误评分及跨画板操作。

**现有 E2E 的 `allPassed: true` 不能作为交互验收通过的依据。**

| 检查项 | 实际结果 | 评审判断 |
|---|---|---|
| 桌面正文行宽 | 平均 76.9 字符 | ❌ 超出产品目标 60–68 |
| 清洗模式切换 | 同一段落从 -40px 移到 366px | ❌ 跳动 406px |
| 初始文章列表 | 200 条中 85 条来源名为空 | ❌ 42.5% 缺失 |
| iPad 脑图 | 2 个节点、1 条连线 | ⚠️ 第二个节点明显裁切 |
| 手机查词浮层 | 高约 267px | ⚠️ 底部选词会被遮挡 |
| 桌面跨篇回跳 | 正确命中原句 SID | ✅ |
| 复习评分 | 待复习数从 2 变为 1 | ✅ |
| 控制台及 API 5xx | 均为 0 | ✅ |

证据见 [e2e-report.json:24–139](e2e-artifacts/e2e-report.json#L24)、[诊断结果:687–703](e2e-artifacts/e2e-report.json#L687)。

以下代码路径默认相对于 `apps/web/src/`，服务端路径另行标明。

---

## 二、懒人效率专项评估

以操作对象已经出现在屏幕上为起点，计算完成任务所需的点击、按键或手势次数。

| 操作 | 当前最短路径 | 步数 | 评价 |
|---|---|---:|---|
| 查词 | 点击英文单词 | 1 | ✅ 理想 |
| 查词后制卡 | 点击叠层＋ | 1 | ✅ 理想 |
| 指定目标词制卡 | 点词 → 点制卡 | 2 | ✅ 合理 |
| 整句制卡 | 悬停后点句侧栏 / `S` | 1 | ✅ |
| 整句摘录 | 悬停后点脑图 / `M` | 1 | ✅ |
| 手机整句制卡、摘录 | 右滑、左滑 | 1 | ❌ 实现不稳定 |
| 脑图连线 | 拖动右侧圆环到目标节点 | 1 | ✅ 触控热区需改善 |
| 脑图节点转卡 | 选中节点 → 点制卡 | 2 | ⚠️ 已选中时为 1 步 |
| 脑图回跳原文 | 点击左侧来源色点 | 1 | ⚠️ 很难发现 |
| 复习翻面和评分 | 点卡片 → 点评分或再次点卡片 | 2 | ✅ 理想 |
| 复习回跳原文 | 点击顶部来源 / `O` | 1 | ✅ |
| 手机查词后切换复习 | 关闭浮层 → 点复习 | 2 | ⚠️ 可以进一步减少 |

代码依据包括 [SentenceSpan.tsx:146–164](apps/web/src/components/reader/SentenceSpan.tsx#L146)、[WordBubble.tsx:141–164](apps/web/src/components/reader/WordBubble.tsx#L141)、[useKeys.ts:65–79](apps/web/src/views/useKeys.ts#L65)、[BoardNode.tsx:93–128](apps/web/src/components/board/BoardNode.tsx#L93)、[ReviewView.tsx:145–175](apps/web/src/views/review/ReviewView.tsx#L145)。

**判断：当前最大的效率损失来自操作后丢失当前位置、错误提交和恢复成本。** 这些问题比再减少一次点击更值得优先解决。

---

# 三、P0 阻塞级问题

## P0-1　阅读中段查词会突然跳回文章顶部

**关联截图：** `01-reader-bilingual.png`、`02-word-lookup.png`、`07-mobile-reader.png`

这是整个产品最严重的阅读体验问题。

我在隔离环境中复现了以下过程。

| 操作 | 滚动位置 |
|---|---:|
| 阅读至文章第 13 段 | 1677px |
| 点击尚未查过的单词 | 1677px |
| 查词响应返回后 | **0px** |
| 查词浮层 | 随之消失 |

### 根因

[useReaderScroll.ts:36–54](apps/web/src/views/reader/useReaderScroll.ts#L36) 的定位逻辑依赖整个 `detail` 对象。

查词成功后，[study-actions.ts:99–121](apps/web/src/store/study-actions.ts#L99) 更新单词标记，同时创建新的 `detail` 对象，导致阅读定位逻辑重新执行。

制卡、摘录、星标、自动标记已读也存在同类风险。

另外，清洗切换还有独立的定位逻辑，[useReaderScroll.ts:57–70](apps/web/src/views/reader/useReaderScroll.ts#L57) 强制将段落顶部对齐，无法保持原有阅读位置。

### 修复方案

- 将阅读定位与文章数据更新彻底解耦。
- 仅在首次打开文章、切换文章、主动回跳时执行定位。
- 清洗、双语、字号变化时，保存首个可见句子的 `sid + 相对屏幕偏移`，重排后恢复。
- 查词、制卡、摘录等标记更新禁止触发重新定位。

**验收标准：** 查词、制卡、摘录期间正文位移为 0，切换排版模式后阅读锚点偏移不超过 4px。

---

## P0-2　手机滚动复习卡可能直接提交 Easy 评分

**关联截图：** `05-review-card.png`

隔离验证中，一张尚未翻面的复习卡，向上滑动约 80–96px，前端直接发出了：

```json
{"grade":"easy"}
```

短卡和超过一屏的长卡均可复现。

用户可能只是想继续向下阅读，却已经提交了最容易的评分，影响后面的复习调度。

### 代码证据

- [ReviewCard.tsx:24–47](apps/web/src/components/review/ReviewCard.tsx#L24) — 拖动逻辑没有接收翻面状态。
- [useCardDrag.ts:53–62](apps/web/src/components/review/useCardDrag.ts#L53) — 达到阈值即可触发评分。
- [domain/review.ts:86–95、150–158](apps/web/src/domain/review.ts#L86) — 上滑判定为 Easy，提交阈值为 56px。
- [review.css:44–52](apps/web/src/styles/review.css#L44) — 整张卡片设置了 `touch-action: none`。
- [服务端 review.ts:9–17](apps/server/src/domains/cards/application/review.ts#L9) — 评分会更新调度并记录复习结果。

### 修复方案

建立明确的复习状态流转。

```text
正面 → 翻面 → 允许评分 → 提交 → 下一张
```

- 正面永远不能提交评分。
- 上下滑动优先保留正常阅读滚动。
- 翻面后允许左右滑动评分，Easy 和 Hard 保留独立按钮。
- 评分支持短时撤销，恢复原调度状态。
- 所有评分入口共用同一套状态约束。

这样可以从设计上消除未翻面就被评分的可能。

---

## P0-3　切换画板后，摘录操作可能删除另一张画板的节点

**关联截图：** `03-reader-split-map.png`、`04-mindmap-cross.png`

这是一个隐藏的数据丢失风险。

我使用两张模拟画板验证了以下流程。

1. 句子已经摘录到画板 A。
2. 当前画板切换为 B。
3. 点击该句的摘录按钮。
4. 前端发出了删除画板 A 原节点的请求。

```http
DELETE /api/boards/A/nodes/oldNode
```

### 根因

[domain/words.ts:64–70](apps/web/src/domain/words.ts#L64) 查找已有摘录时仅判断句子或段落，没有校验所属画板。

[study-actions.ts:86–97](apps/web/src/store/study-actions.ts#L86) 检测到已有摘录后直接执行删除。

服务端 [node-rows.ts:21–23](apps/server/src/domains/boards/infrastructure/node-rows.ts#L21) 返回该文章在所有画板中的摘录标记，而 [nodes.ts:95–103](apps/server/src/domains/boards/application/nodes.ts#L95) 删除节点时还会删除关联连线。

### 修复方案

- 摘录身份统一使用 `boardId + articleId + pid + sid`。
- 允许同一句话进入不同画板。
- 当前画板未收录时，一键添加。
- 已收录时，点击优先定位现有节点。
- 删除作为独立操作，保留完整撤销能力。

**同一个勾选图标不应该在用户无法判断作用范围时承担数据删除功能。**

---

## P0-4　触摸手势被系统取消后，仍可能执行删除

**关联截图：** `07-mobile-reader.png`

目前句子滑动的结束事件和取消事件使用相同处理函数。

[SentenceSpan.tsx:83–86](apps/web/src/components/reader/SentenceSpan.tsx#L83)

```tsx
onPointerUp={swipeHandlers.onEnd}
onPointerCancel={swipeHandlers.onEnd}
```

[SentenceSpan.tsx:227–235](apps/web/src/components/reader/SentenceSpan.tsx#L227) 根据滑动位移直接提交操作。

隔离验证发现两种问题：

- 模拟正常触摸横滑 96px，在 Chromium 中约 24px 就被浏览器取消，制卡没有执行。
- 合成越过阈值后的取消事件，已保存句子触发了删卡请求。

文章列表 [ArticleRow.tsx:38–41、94–103](apps/web/src/components/library/ArticleRow.tsx#L38) 也存在类似设计。

更严重的是，[study-actions.ts:197–237](apps/web/src/store/study-actions.ts#L197) 的阅读页撤销通过重新添加实现，无法保证恢复原卡学习进度、目标词以及原节点连线。

### 修复方案

- 正常释放才允许提交，取消事件只负责回弹。
- 阅读滚动容器正确声明 `touch-action: pan-y`，保留纵向滚动。
- 识别水平意图后捕获指针，排除系统边缘返回手势。
- 手势完成后抑制额外的点击事件。
- 撤销恢复原对象及其关联数据，避免通过重新创建模拟恢复。

---

# 四、P1 明显体验缺陷

## P1-1　英文正文实际行宽过长

**截图：** `01-reader-bilingual.png`

桌面阅读页第一眼很舒服，但连续阅读时眼睛回扫下一行的距离偏长。

| 参数 | 当前 | 建议 |
|---|---:|---:|
| 正文字号 | 20px | 保持 |
| 行高 | 34px | 保持 |
| 行高比例 | 1.7 | 保持 |
| 正文列宽 | 712px | 约 590–630px 起调 |
| 平均每行字符 | 76.9 | 60–68 |
| 最长采样行 | 80 | 进一步收窄 |

[styles/tokens.css:4–11](apps/web/src/styles/tokens.css#L4) 设置了 `64ch`，但比例字体的实际字符平均宽度与数字 `0` 的宽度存在差异。

[E2E 脚本:673–689](e2e/run-e2e.mjs#L673) 实际允许 50–84 字符通过，因此掩盖了问题。

**建议：** 按字体分别校准阅读列宽。当前衬线字体可以从 `53–56ch` 开始，根据真实英文段落测量调整。手机继续以左右边距优先。

60–68 字符是本项目明确的[阅读验收目标](docs/interaction-design.md#L383)，不应误解为 Apple HIG 的强制数值。

---

## P1-2　iPad 分屏脑图存在明显裁切

**截图：** `06-ipad-split.png`

这是 7 张截图中最直观的布局缺陷。

当前阅读区宽 635px，脑图区宽 389px。第二个节点只有左边缘及少量文字露出屏幕，无法完整阅读。

```text
当前

┌──────────────┬──────────────┐
│              │ [节点 A]───[节│
│    文章      │              │
│              │   大量空白   │
└──────────────┴──────────────┘
```

原因见：

- [tokens.css:20](apps/web/src/styles/tokens.css#L20) — 脑图宽度固定按视口比例计算。
- [board.css:175–185、297–300](apps/web/src/styles/board.css#L175) — 画布裁切，节点宽 212px。
- [domain/board.ts:159–167](apps/web/src/domain/board.ts#L159) — 自动适配只处理最小坐标，没有计算整张图的包围盒与可视范围。
- [useBoardStage.tsx:239–259](apps/web/src/views/board/useBoardStage.tsx#L239) — 缺少完整缩放适配。

### 建议布局

```text
窄分屏                       全屏

┌──────────┐              ┌───────────────────┐
│ [节点 A] │              │ [节点 A]──[节点 B] │
│     │    │              │                   │
│ [节点 B] │              └───────────────────┘
└──────────┘
```

- 窄分屏默认纵向紧凑排列，保留完整文字。
- 全屏保留自由画布与横向树状布局。
- 支持双指缩放、适应画布、聚焦当前节点。
- 新摘录进入画布时自动确保可见。
- 分屏和全屏共享知识结构，分别保存视口与布局状态。

现有 [iPad E2E:1358–1383](e2e/run-e2e.mjs#L1358) 只验证左右容器宽度及部分按钮尺寸，没有验证节点是否完整可见。

---

## P1-3　iPhone 查词浮层遮住选词和底部导航

**截图：** `07-mobile-reader.png`

当前底部浮层本身的视觉质量很高，但存在三个实际问题。

1. 浮层顶部位于屏幕 Y=577px，点按更底部的词会遮住原文。
2. 浮层完全覆盖底部模式胶囊，同时留下较大的空白区域。
3. 顶部绘制了拖动把手，组件却没有对应的拖动关闭或展开逻辑。

隔离验证中，点击 Y=694px 的单词后，该位置确实被查词浮层覆盖。

代码见 [reader.css:467–489](apps/web/src/styles/reader.css#L467)、[chrome.css:403–432](apps/web/src/styles/chrome.css#L403)、[WordBubble.tsx:38–65](apps/web/src/components/reader/WordBubble.tsx#L38)。

现有手机 E2E 特意选择 Y=90–580px 的词，并使用键盘 Escape 关闭浮层，[run-e2e.mjs:1456–1505](e2e/run-e2e.mjs#L1456)，没有完整覆盖真实单手操作。

### 修复方案

- 浮层出现后自动将目标词移动至浮层上方至少 24px。
- 区分程序自动滚动和用户滚动，避免自动定位触发关闭。
- 支持下滑关闭、上拉展开。
- 关闭按钮或底部手势应位于拇指可达区域。
- 浮层打开时明确隐藏底部胶囊，移除为已被覆盖的导航预留的多余空间。
- 制卡成功后提供直接进入复习的快捷入口。

---

## P1-4　语境翻译错误被完整带入复习卡

**截图：** `01-reader-bilingual.png`、`02-word-lookup.png`、`05-review-card.png`

这个问题非常影响英语学习产品的可信度。

原文：

> If you don't have these, no amount of polish from agents will save it.

当前译文：

> 如果你没有这些，中介再多的抛光也救不了它。

结合文章语境，建议译为：

> 如果缺少这些，即使让 AI 智能体反复润色，也无济于事。

当前查词将 `agents` 解释为「代理人」，整句又翻译成「中介」，出现明显的上下文不一致。

[服务端 lookup.ts:41–59、86–101](apps/server/src/domains/ai/application/lookup.ts#L41) 分别获取词义与句子翻译。[make-card.ts:13–33](apps/server/src/flows/make-card.ts#L13) 制卡时再次获取翻译与目标词。

### 修复方案

- 查词、双语阅读、复习卡共享同一份语境解析结果。
- 将文章标题、当前段落及上下文纳入消歧。
- 保留词典基础义和语境义的区分。
- 支持直接修改卡片背面的错误释义。
- 对无法可靠获取语境义的情况提供可识别的降级状态。

对于学习工具，错误信息被反复记忆的成本很高。

---

## P1-5　脑图连线和来源回跳的操作热区偏小

**截图：** `04-mindmap-cross.png`、`06-ipad-split.png`

| 控件 | 可见尺寸 | 实际热区 | 建议触控热区 |
|---|---:|---:|---:|
| 来源回跳圆点 | 13px | 34×34 | 44×44 |
| 连线圆环 | 9px | 36×36 | 44×44 |
| 节点工具按钮 | 17px 图标 | 至少 36×36 | 44×44 |
| 查词操作按钮 | 18px 图标 | 87×44 | 保持 |
| 复习评分按钮 | 14px 圆点 | 56×64 | 保持 |

代码见 [board.css:340–359、436–485](apps/web/src/styles/board.css#L340)。

Apple [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) 给出的 iOS、iPadOS 默认控件尺寸为 44×44pt，最低参考尺寸为 28×28pt。这里建议按照默认舒适尺寸优化高频操作，Web 端以对应 CSS 逻辑尺寸作为验收参考。

### 修复方案

- 保留细小、精致的视觉圆点，扩大透明命中区域。
- 来源标题也允许单击回跳。
- 选中节点时增强连线把手的可见性。
- 支持点击起点、再点击终点的替代连线方式。
- 连线删除改成选中后出现删除操作，减少误删。

目前 [BoardEdges.tsx:34–42](apps/web/src/components/board/BoardEdges.tsx#L34) 使用双击连线直接删除，发现成本和误操作风险都偏高。

---

## P1-6　零说明文字做到了，自解释性还不够

**截图：** `01-reader-bilingual.png`、`04-mindmap-cross.png`、`05-review-card.png`

现有 DOM 检查没有发现违规的说明文字，这一点值得肯定。但以下符号仍然容易产生歧义。

| 当前符号 | 用户可能理解 | 实际功能 | 建议 |
|---|---|---|---|
| ◉ / ○ | 选中 / 未选中 | 未读 / 全部 | 全部改用列表或叠页图标 |
| ✧ | AI 总结、AI 助手 | 正文清洗 | 增加正文横线与清洗动作特征 |
| 两个 ☆ | 收藏按钮重复 | 筛选收藏 / 收藏当前文章 | 筛选端使用带列表的星标 |
| 脑图右上黄点 | 未读、通知 | 当前画板颜色 | 将颜色融入图标主体 |
| 节点左侧色点 | 来源识别 | 点击回跳 | 允许来源标题共同响应 |
| 绿色评分外环 | 已经选中 | 默认 Good | 改为轻微尺寸强调，按下时才显示选择环 |
| 喇叭 | 播放一次 | 切换自动朗读 | 单击播放，长按切换自动朗读 |

最后一项尤其值得修正。[ReviewCard.tsx:93–100](apps/web/src/components/review/ReviewCard.tsx#L93) 显示普通喇叭，但 [ReviewView.tsx:212–221](apps/web/src/views/review/ReviewView.tsx#L212) 会修改持久化自动朗读偏好。

其他证据见 [TopBar.tsx:150–181、214–239](apps/web/src/components/chrome/TopBar.tsx#L150)、[ModeTabs.tsx:96–112](apps/web/src/components/chrome/ModeTabs.tsx#L96)、[GradeDots.tsx:22–38](apps/web/src/components/review/GradeDots.tsx#L22)。

**建议继续坚持零常驻说明文字，同时允许悬停提示、长按预览、操作中的短暂反馈和无障碍标签。**

---

## P1-7　次级信息对比度不够

**截图：** `01-reader-bilingual.png`、`03-reader-split-map.png`、`04-mindmap-cross.png`

根据 Paper 主题实际颜色计算：

| 内容 | 对比度 | 判断 |
|---|---:|---|
| 英文正文 | 13.33:1 | 优秀 |
| 中文译文 | 5.03:1 | 合格 |
| 脑图节点来源标题 | 3.03:1 | 偏低 |
| 选中文章的时间 | 2.62:1 | 偏低 |

代码见 [tokens.css:33–46](apps/web/src/styles/tokens.css#L33)、[board.css:421–429](apps/web/src/styles/board.css#L421)、[library.css:142–146、166–172](apps/web/src/styles/library.css#L142)。

可参考 [WCAG 2.2 普通文本对比度要求](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)，普通小字号文本应达到 4.5:1。

**建议：** 将承担实际信息的次级文字调整到接近 `--ink-2` 的明度，保留 `--ink-3` 用于装饰性元素。脑图来源标题建议提升至 12.5–13px。

---

## P1-8　文章来源缺失，削弱跨篇整理价值

[E2E 报告:687–692](e2e-artifacts/e2e-report.json#L687) 显示初始列表 200 条文章中有 85 条缺失来源名称。

截图展示的是经过筛选的文章，因此没有完整暴露该问题。

[ArticleRow.tsx:114–120](apps/web/src/components/library/ArticleRow.tsx#L114) 直接显示 `article.feedTitle`，没有缺失兜底。

另外，截图 01 的订阅源同时出现两个 `A`，依赖蓝色和绿色进行区分。[FeedStamps.tsx:62–80](apps/web/src/components/library/FeedStamps.tsx#L62) 只取标题首字符。

### 修复方案

- 优先修复数据同步时的文章与来源关联。
- 建立统一来源展示逻辑，缺失时依次使用订阅源名称、网站域名、作者。
- 重复首字母优先显示头像、网站图标或两个字符的缩写。
- 阅读页、列表、脑图、复习卡共享来源身份。

---

# 五、P2 打磨建议

| 问题 | 截图 / 代码依据 | 具体建议 |
|---|---|---|
| 分屏长标题占用过多首屏 | 图 03、06；[reader.css:64–70、441–449](apps/web/src/styles/reader.css#L441) | 窄分屏标题降至 26–28px，最多显示三行，可展开 |
| 中英文内容重复 | 图 03、06；[ParaBlock.tsx:43–48](apps/web/src/components/reader/ParaBlock.tsx#L43) | 原文已经是中文或译文与原文相同时，隐藏重复译文 |
| 原文出现 `&gt;` | 图 03 左侧列表 | 在内容归一化阶段统一解码 HTML 实体，标题与正文共用处理 |
| 复习卡短句留白过大 | 图 05；[review.css:166–175](apps/web/src/styles/review.css#L166) | 将固定四行最小高度调整为按内容及屏幕高度自适应 |
| 桌面句侧栏过淡 | 图 02；[reader.css:314–325](apps/web/src/styles/reader.css#L314) | 悬停句子后适度提高透明度，避免有效操作看起来像禁用状态 |
| 查词气泡可能越界 | 图 02；[WordBubble.tsx:171–188](apps/web/src/components/reader/WordBubble.tsx#L171) | 根据实际气泡高度计算上下位置，避免固定 236px 判断 |
| 已查、学习中、到期难区分 | 图 02、07；[reader.css:239–249](apps/web/src/styles/reader.css#L239) | 保留虚线和实线，到期增加独立形状变化，避免仅依赖颜色深浅 |
| 手机顶栏隐藏后空间没有释放 | [chrome.css:23–34、394–396](apps/web/src/styles/chrome.css#L394) | 隔离实测隐藏后阅读区仍从 Y=52 开始，建议顶栏改为覆盖式布局 |
| 回跳脉冲缺少静态替代 | [reader.css:199–201](apps/web/src/styles/reader.css#L199)、[base.css:207–231](apps/web/src/styles/base.css#L207) | 减弱动态效果开启时，改用短暂静态描边定位原句 |
| 查词失败反馈不足 | [study-actions.ts:49–56](apps/web/src/store/study-actions.ts#L49) | 请求失败时显示可点击的重试图标，保留原文及选词状态 |

---

# 六、值得保留的交互亮点

## 1. Paper 暖纸阅读体系非常成功

**截图 01、05、07。**

暖米色背景、深褐色正文、低饱和砖红强调色和衬线字体形成了统一的阅读环境。

尤其是截图 01 的正文排版：

- 20px 正文字号。
- 1.7 倍行高。
- 中文译文使用独立无衬线字体。
- 译文字号为正文的 86%。
- 双语段落之间保持清晰的视觉间距。

这些设计已经相当成熟。

**建议保留现有字体、色彩与双语层级，只调整实际行宽和少量次级文字对比度。**

## 2. 查词、制卡、摘录共用一套操作语言

**截图 02、07。**

查词气泡直接提供发音、句子翻译、制卡、摘录，用户无需进入独立词典页面。

[Glyphs.tsx:14–39](apps/web/src/components/chrome/Glyphs.tsx#L14) 使用目的地图标叠加 `＋` 和 `✓` 表达动作与完成状态。

这是整套零说明文字设计中最成功的部分。

## 3. 来源颜色贯穿多个工作空间

**截图 03、04、05。**

Addy 的蓝色、Thariq 的绿色从侧栏延续到阅读页、脑图节点和复习卡。

跨篇连接线还使用了来源渐变色，真实 E2E 已验证生成了一条跨来源渐变连线。

这种视觉连续性能帮助用户快速识别知识出处，建议长期保留。

## 4. 摘录收件区降低了整理压力

**截图 03。**

用户可以先摘录，再进入脑图整理，无需每次摘录都选择位置、父节点或分类。

`inbox` 收件区加虚线边框的设计非常适合连续阅读。

应继续保留这种先收集、后整理的工作方式。

## 5. 句子复习卡的方向正确

**截图 05。**

复习卡保留英文原句、目标词、中文译文和来源，四个评分按钮直接展示下一次复习间隔。

纸质索引卡的横线和红色分隔线也形成了独立于阅读页面的记忆场景。

服务端 [save.ts:28–47](apps/server/src/domains/cards/application/save.ts#L28) 已经支持同一句话合并多个目标词，能够避免重复制作近似卡片。

这些都是值得保留的核心能力。

## 6. 跨篇回跳已经具备正确的技术基础

**截图 04，E2E 报告第 97–104 行。**

当前回跳携带文章 ID、段落 ID 和句子 ID，并命中了正确的原句。

[BoardView.tsx:72–81](apps/web/src/views/board/BoardView.tsx#L72) 和 [useReaderScroll.ts:41–54](apps/web/src/views/reader/useReaderScroll.ts#L41) 已经具备精确定位和约 1.6 秒脉冲反馈的基础。

后续重点是保证回跳前后的画布视口、当前节点和阅读位置都能完整恢复。

---

# 七、建议修复顺序

| 优先顺序 | 修复内容 | 预期收益 |
|---|---|---|
| 第一批 | 阅读定位解耦 | 消除查词、制卡、清洗时的跳页 |
| 第一批 | 手势状态管理、评分保护、完整撤销 | 消除误评分与误删除 |
| 第一批 | 按画板隔离摘录身份 | 保护跨篇知识资产 |
| 第二批 | iPad 自适应脑图、手机浮层 | 提升多端实际可用性 |
| 第二批 | 语境翻译统一、来源信息补全 | 提升学习可信度 |
| 第三批 | 行宽、对比度、图标语义、留白 | 提升整体精致度 |

---

## 最终结论

EasyRSS 最值得坚持的是这条产品路径：

**阅读原文 → 顺手查词 → 随手制卡或摘录 → 跨篇建立联系 → 在原句中复习 → 随时回到出处。**

这条路径已经跑通，视觉风格也有辨识度。

我建议保留现有视觉设计，优先解决四个 P0。尤其是阅读位置、手势提交边界和知识数据的可恢复性，这三点决定了用户是否敢放心地长期使用。

**当前评分 6.6 分，核心问题修复后，有达到 8.5 分以上的潜力。**

本次仅进行评审及隔离交互验证，未修改仓库代码或真实学习数据。iPhone、iPad 的补充验证使用浏览器触控模拟，尚未通过真实设备 Safari、Apple Pencil 和系统返回手势验收。