<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-TITLE: NewMind 对等 XMind 26 本地功能 -->
<!-- DSH-STATUS: closed -->
<!-- DSH-LABELS: wayfinder:map -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-map -->
<!-- DSH-CREATED: 2026-12-01T01:44:33.972Z -->

# NewMind 对等 XMind 26 本地功能

## Destination

在 Obsidian 内把 XMind 26 桌面版**可离线复刻**的能力逐项补齐，发布 NewMind v2：P0 编辑、P1 视图与样式、P2 文件互通。验收以本图维护的功能对等矩阵为准；云端协作、AI、团队/空间、移动端不纳入。

## Notes

- 用户 2026-12-01 确认范围：P0+P1+P2「本地编辑对等」，排除云端 / AI / 团队 / 移动端（本会话原话：`本地编辑对等：P0 编辑 + P1 视图样式 + P2 文件互通（推荐）`）。
- 本图**把执行并入**：实现票（`wayfinder:task`）也是地图工单；每票在 Answer 记录决策与验收证据，而不是先规划完再另开工程。
- 现状基线：v1 仅向右逻辑图、单画布、纯文本主题 + 软换行、纯文本备注、折叠、撤销重做、单选 / 方向键、缩放平移适应；文件为 frontmatter + JSON，严格校验，未知字段拒写。
- 数据仍是「一个逻辑图 = 一个 `.md`」；附件走 vault 相对路径；不劫持普通 Markdown。
- 每个实现票的完成门槛：`npm test` 与 `npm run build` 通过；新增行为有 vitest 覆盖；视觉变更更新 `docs/preview` 证据。
- 交互对齐 XMind 26，UI 适配 Obsidian：画布浮动工具栏、右键菜单、命令面板与插件设置页；不照搬 XMind 的窗口 / 账号体系。
- 术语沿用 `GLOSSARY.md`；v2 新词随票补充，不把实现细节塞进术语表。
- 研究文件：`docs/research/xmind-26-feature-inventory.md`、`docs/research/xmind-26-file-format-and-shortcuts.md`。
- 地图只做索引：决策与细节在票里，这里只留一行 gist。

## Decisions so far

<!-- 每条一行：已关闭票的结论摘要 + 链接 -->
- [XMind 26 功能清单与差距矩阵](issues/01-xmind-26-功能清单与差距矩阵.md): 研究完成，产出 `docs/research/xmind-26-feature-inventory.md`（521 行）。结论：v1 已覆盖「树 + 折叠 + 缩放 + 四色 + 自有格式」最小闭环；差距分三层——表达力（富文本/备注富文本…
- [.xmind 格式与 XMind 26 快捷键](issues/03-xmind-格式与-xmind-26-快捷键.md): 研究完成，产出 `docs/research/xmind-26-file-format-and-shortcuts.md`（677 行）。关键结论：`.xmind` 是 zip；`content.json` 根为 sheet 数组，topi…
- [v2 数据模型与 v1 迁移策略](issues/02-v2-数据模型与-v1-迁移策略.md): 用户拍板：v1 打开时按 v1 解析、可正常编辑；首次保存时自动升级为 v2，升级前在同目录写 `.bak` 备份，并提示一次。未知字段继续拒写；v1 文件永久可读。技术决定：文件 `version: 2`；富文本用「分段数组」而非偏移量—…
- [多 Sheet 与文件组织](issues/10-多-sheet-与文件组织.md): 用户拍板：单文件多 Sheet。v2 文档结构改为 `{ version: 2, sheets: NewMindSheet[], activeSheetId }`；`NewMindSheet = { id, title, root, rel…
- [交互承载与 UI 形态](issues/05-交互承载与-ui-形态.md): 用户拍板：浮动工具栏 + 右键菜单 + 画布内属性面板三件套，不新增 Obsidian 常驻侧边栏。选中主题时浮动条给高频动作（加子级/同级、标记、待办、备注、样式）；右键菜单给结构动作（加父级、删除单主题、关系线、外框、概要、标注、复制样…
- [实现 v2 文档模型、迁移与严格校验](issues/04-实现-v2-文档模型-迁移与严格校验.md): 已实现 v2 文档模型与严格校验：`src/model/document.ts` 定义 v2 节点/Sheet/关系线/外框/主题设置，单 Sheet 简写与多 Sheet 显式两种落盘形态，`validateDocument` 按 ver…
- [实现富文本主题编辑](issues/08-实现富文本主题编辑.md): 已完成主题富文本：新增 src/model/rich-text.ts（applyMark/toggleMark/spansForLine/spansToPlainText），ChartStore 增 set-spans/set-style …
- [实现标记、贴纸、标签、编号、待办](issues/06-实现标记-贴纸-标签-编号-待办.md): 已完成标记/标签/待办/编号：新增 src/model/markers.ts（34 个离线标记，6 组）；LayoutNode 与 scene 渲染标记徽标、标签文本、待办勾选框，父主题 numbering 给子主题加 1/A/I 前缀；C…
- [实现关系线、边界、概要、标注、浮动主题](issues/09-实现关系线-边界-概要-标注-浮动主题.md): 已实现并验证：document.ts 增 TopicSummary/callout 并严格校验范围与嵌套；chart-store 增 10 条结构命令（首次使用 sheet 级数据自动 ensureSheets）；layout/scene/…
- [实现图片、附件、音频、公式、超链接](issues/07-实现图片-附件-音频-公式-超链接.md): 已实现本地图片/附件/音频/公式/超链接：TopicPatch 与 patch-topic 支持五个字段；layout 按图片尺寸撑高主题并为公式留位；scene 输出 SceneImage、公式文字与 link/attachment/au…
- [实现多选、拖拽换位与剪贴板](issues/13-实现多选-拖拽换位与剪贴板.md): 模型新增 delete-many/toggle-collapse-many/set-style-many/move-node/paste-subtrees 与 cloneSubtreeWithFreshIds；场景支持多选高亮、落点提示和框…
- [实现查找替换、过滤、备注总览、主题计数](issues/11-实现查找替换-过滤-备注总览-主题计数.md): 已实现 ChartStore replace-text（递归主题与备注并清理 spans）、顶部查找栏（计数/上下跳转/替换全部/仅显示匹配分支淡出其余主题）、NotesOverviewModal 备注总览、状态栏主题计数；命令 find-…
- [实现多结构与高级布局](issues/12-实现多结构与高级布局.md): 实现四种结构 logic-right/logic-left/mindmap/org-down 与紧凑布局：document/sheet 的 structure、compact 字段进入严格校验与 .md 序列化；layoutChart 增加…
- [实现多 Sheet（按 Q2 结论）](issues/14-实现多-sheet-按-q2-结论.md): 单文件多 Sheet 已完成：ChartStore 新增 add-sheet/remove-sheet/rename-sheet/select-sheet，切换时同步 document.root 镜像；视图顶部 Tab 支持切换、双击重命名…
- [实现主题、骨架、配色、字体与线宽](issues/17-实现主题-骨架-配色-字体与线宽.md): 实现五套内置主题骨架（经典深色/浅色/活力/单色/海洋），新增 themes.ts 的 resolveTheme/paletteForTheme，ThemeSettings 增 skeleton/fontSize；布局按骨架派生背景、分支/…
- [实现 Outliner、ZEN 与 Pitch/演示](issues/15-实现-outliner-zen-与-pitch-演示.md): 实现大纲、专注模式与演示：新增 outliner.ts（outlineRows/findLocation/indentTopic/outdentTopic/pitchFrames）与 OutlinerModal（缩进输入框、Tab/Shif…
- [实现 .xmind 导入导出](issues/19-实现-xmind-导入导出.md): 完成 .xmind 互导：`src/model/xmind.ts` 用 fflate 读写 zip，导入单/多 Sheet、层级、备注、标记、标签、图片、关系线、外框、概要，未知特性给 warning；导出 XMind 26 可打开的 co…
- [实现 Markdown/OPML 导入导出、打印与图片导出](issues/16-实现-markdown-opml-导入导出-打印与图片导出.md): 完成大纲与图片导出：新增 `src/model/outline-formats.ts`（Markdown 缩进列表与 OPML 的导入导出，OPML 保留备注/链接，非法行给 warning）、`src/render/svg-export.…
- [整体验证与 v2 发布](issues/18-整体验证与-v2-发布.md): 2.0.0 发布验收完成：npm test 178 项通过；npm run build 通过（main.js 160.4kb）；npm run smoke 注册 1 视图、32 命令、1 ribbon、4 事件；xmind validate…

## Not yet specified

- 富文本 spans 的编辑、测量与换行模型
- 图片 / 附件 / 音频在 vault 中的存储、引用与清理
- `.xmind` 导入导出的保真边界（未知字段、主题样式、多 sheet）
- 多 Sheet 的载体（一个 `.md` 多 sheet vs 多文件）
- 主题 / 骨架 / 配色的数据模型与继承关系
- 甘特图 / 任务管理 / 演示模式是否落 P1 或 P2
- 大图性能（1000+ 节点、虚拟化）
- v1 文件升级策略（自动 / 显式、备份、只读）

## Out of scope

- 云端协作、评论、团队 / 空间 / SSO、分享到 Xmind Gallery
- XMind AI 全家桶（Agent、Create with AI、Pitch Video、MCP / CLI 等）
- 移动端
- XMind 账号与订阅体系

## 进度

- 进度：100%（2026-12-01T15:30:05+08:00）：19/19 子票关闭；2.0.0 验收与发布完成
