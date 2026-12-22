# NewMind 2.0 与 XMind 26/27 桌面版功能差距分析

> **调研日期**：2026-12-21（Asia/Shanghai）  
> **问题**：当前 NewMind Obsidian 插件与 XMind（重点为本地桌面版、尽量核对到最新 XMind 26）相比，功能还差哪些？差距多大、优先级如何？  
> **性质**：事实核对与下一阶段投入建议，不是实现计划或 ADR。本报告只新增此文件，没有修改插件源码、配置或依赖，也没有覆盖此前的调研笔记。

## TL;DR

1. **先校准基线：NewMind 已不是旧盘点里的 v1。** 当前分支 `dev`、提交 `b918174bf10bb7aebe748e5aa66cd06c7a505d03`，自报版本 `2.0.0`（[`manifest.json:4`](manifest.json#L4)、[`package.json:4`](package.json#L4)），数据版本常量为 `2`（[`src/model/document.ts:1`](src/model/document.ts#L1)）。旧笔记 [`docs/research/xmind-26-feature-inventory.md:62`](docs/research/xmind-26-feature-inventory.md#L62) 明写以 v1 为基线，因此其中大量“无/纯文本”已过时。
2. **基础编辑不再是主要差距。** 主题增删改、折叠、多选、拖拽移动、撤销重做、多 Sheet、四种结构、标记/标签/待办/编号、关系线/外框/概要/标注/浮动主题、备注/图片/附件/音频/公式、大纲与演示入口、XMind 与 Markdown/OPML 互导入导出均已进入当前代码；其中后几项多为“基本可用”或“仅入口/简化版”，不能宣传成与 XMind 同等成熟。
3. **最大、最该优先补的是“样式系统闭环”。** NewMind 的数据模型已有 `TopicStyle`、`TextSpan`、`LineStyle`、`BoundaryStyle` 及主题骨架字段（[`src/model/document.ts:4-40`](src/model/document.ts#L4)、[`src/model/document.ts:121-131`](src/model/document.ts#L121)），但属性面板只有标记/标签/待办/编号、四种结构、紧凑、五套内置骨架和少量全局字体选项（[`src/view/newmind-view.ts:840-1032`](src/view/newmind-view.ts#L840)）；布局代码未读取 `node.style`，对齐操作只写回 `style.align`。XMind 则对主题、关系线、外框、概要、标注分别提供形状、填充、边框、文字和线型控制（[官方样式指南](https://xmind.com/user-guide/style-new)）。这是 **G3 级真实差距，投入产出比也最高**。
4. **大纲、演示、Zen 是明显的“入口已有、体验差距大”。** 当前 Outliner 只是逐行 `input`，只支持改文字、缩进/反缩进和跳到下一行（[`src/view/outliner-modal.ts:28-70`](src/view/outliner-modal.ts#L28)）；Pitch 只是在弹窗里显示面包屑、标题、备注文本和子主题数量（[`src/view/pitch-modal.ts:54-76`](src/view/pitch-modal.ts#L54)）；Zen 只是切换 CSS 类（[`src/view/newmind-view.ts:1304-1308`](src/view/newmind-view.ts#L1304)）。这些不是缺失入口，但离 XMind 的可视化大纲/演示工作流很远。
5. **XMind 互导目前是“语义子集往返”，不是完整保真。** 导出会嵌入图片并保留基本主题/备注/标签/标记/基本关系线/外框/概要/多 Sheet；但明确警告附件、音频、公式、主题富文本降级/省略（[`src/model/xmind.ts:120-125`](src/model/xmind.ts#L120)），关系线只导出颜色和文字（[`src/model/xmind.ts:154-170`](src/model/xmind.ts#L154)），外框不导出填充/虚线，主题样式不导出。导入只读纯文本备注、背景色和少量结构映射；**静态阅读还发现单 Sheet 导入分支会丢掉关系线、外框、浮动主题和主题设置**（[`src/model/xmind.ts:556-567`](src/model/xmind.ts#L556)），且关系线导入的颜色取值把对象当字符串读、实际会得到空值（[`src/model/xmind.ts:500-508`](src/model/xmind.ts#L500-L508)），两处都需优先用测试复现确认。
6. **搜索、备注和媒体有实质功能，但深度停留在基础层。** 查找只对当前节点文字/备注做不区分大小写的子串匹配，过滤只是淡显非匹配分支（[`src/view/newmind-view.ts:1335-1399`](src/view/newmind-view.ts#L1335)）；备注是纯文本弹窗（[`src/view/note-modal.ts:21-23`](src/view/note-modal.ts#L21)）另有汇总视图；图片/附件/音频/公式多靠手输库内路径或 LaTeX 字符串（[`src/view/newmind-view.ts:1418-1465`](src/view/newmind-view.ts#L1418)），没有 XMind 式的选择器、录音、图形化缩放/样式编辑。
7. **不应把“复制整个 XMind”当目标。** 团队协作、评论、云空间、SSO、Gallery、25/26 的 AI 套件属于范围外或独立能力；Pitch 全功能、Gantt/Task、Zone、自定义贴纸、移动端也不应是近期主线。NewMind 的独特价值在 Obsidian 库内本地工作流：**主题/备注与库内 Markdown、链接、双链、原生日志/同步结合，以及本地优先的 `.md` 可移植数据**（原生格式是带 frontmatter 与 JSON 代码块的 Markdown，见 [`src/model/file-format.ts:15-56`](src/model/file-format.ts#L15)、[`src/model/file-format.ts:75-94`](src/model/file-format.ts#L75)），而不是成为桌面版 XMind 的替代品。

## 1. 基线与范围

### 1.1 NewMind（当前工作树）

| 项 | 本次核实结果 | 证据 |
| --- | --- | --- |
| 分支 / 提交 | `dev`；`b918174bf10bb7aebe748e5aa66cd06c7a505d03`；提交时间 2026-12-21 12:51 +08:00；提交标题“feat: 对齐 XMind 拖拽交互并补齐落点反馈” | 只读 `git status --short --branch`、`git log -1 --format=...` |
| 插件版本 | `2.0.0`；要求 Obsidian `>=1.5.0`；`isDesktopOnly: true` | [`manifest.json:4-8`](manifest.json#L4-L8)、[`package.json:4`](package.json#L4) |
| 运行依赖 | 仅 `fflate`；测试栈为 Vitest + jsdom，不能据此认为可移动端运行 | [`package.json`](package.json) |
| 文件格式版本 | `NEW_MIND_VERSION = 2`，兼容读取 v1 并迁移 | [`src/model/document.ts:1-2`](src/model/document.ts#L1-L2)、[`src/model/document.ts:1125`](src/model/document.ts#L1125) 附近 `migrateLegacyDocument` |
| 验证情况 | `npm test -- --reporter=dot` 在加载配置时因 Vitest 调起 esbuild 报 `Error: spawn EPERM`，**测试套件本次未能验证，不代表测试失败或产品缺陷**；没有启动 Obsidian 做人工 UI 验收 | 本次命令输出；测试文件 15 个，见 `tests/` |

### 1.2 XMind（官方与本地只读核查）

| 项 | 本次核实结果 | 证据 |
| --- | --- | --- |
| 最新 XMind 26 桌面版 | XMind **26.05.01107**，官方 changelog 标注 **2026-09-09**，内容为若干修复（含特定纸张打印输出）；XMind 26 系列末期还包含 2026-08-10 的 **26.05.01106**：新增浮动工具栏、Add Topic 按钮、编辑器/设置重设计、4 种新流程图主题形状 | [官方 Changelog](https://xmind.com/changelog)（本次抓取桌面版条目）；旧盘点 [`docs/research/xmind-26-feature-inventory.md:14-18`](docs/research/xmind-26-feature-inventory.md#L14-L18) 是 2026-12-01 的 26.5.1107 历史快照 |
| 本机当前安装版 | 本地安装目录已更新为 **Xmind 27.01.05089**，`buildNumber` 为 `202611160719`，包内 `version: 27.01.05089`；官方 changelog 的 27.01.05089 日期为 2026-11-17，主要为云功能恢复、AI 中断、浮动主题对齐/分布、Linux 保存等修复 | 只读解析本地 `G:\program\Xmind\Xmind.exe` 版本信息及 `resources\app.asar` 内 `package.json`；[官方 Changelog](https://xmind.com/changelog) |
| 本次横向对比口径 | **以 XMind 26 最终版的核心桌面能力为基准；对 27.01 仅作“更新但不改变差距结论”的补充。** 当前官方指南是 2026-12-21 在线版本，可能随 27.01 更新；本报告只把在 26 系列已获官方来源交叉支持的通用功能归入 26 基线，不把 27 的新增能力算作 NewMind 对 26 的硬缺口 | 版本与变更见官方 changelog；核心功能使用官方指南及旧盘点 2026-12-01/12-03 的 26 时期抓取记录作线索 |
| 不做的核验 | 未启动 XMind GUI 操作每个菜单；未读取或反编译它的业务源码来推断私有行为；未逐项验证付费门槛。XMind 文件格式是私有实现，本报告只依据官方用户文档与 NewMind 自身代码 | — |

> **为什么不再写“XMind 26.5.1107 是本机版本”**：那是旧盘点的历史事实；到 2026-12-21，本机已升级为 27.01.05089。26.05.01107 仍是可核到的最后一个 26.x 正式版，而不是当前安装版。

## 2. 方法与证据规则

- **NewMind 证据优先级**：当前源码与测试名 > `manifest`/`package` > 旧调研文档。旧盘点只能解释历史差距，不能作为当前状态证据。文件引用均使用仓库相对路径 + 行号，测试名来自当前 `tests/*.test.ts`，但本次测试运行被环境拦截，故测试名只证明“仓库声明/覆盖了该行为”，不冒充本次通过。
- **XMind 证据优先级**：XMind 官方 changelog/官方用户指南/官网 > 旧盘点中引用的官方链接。XMind 核心功能行的来源直接链接到官方指南；旧盘点仅用于说明它当时抓到的页面清单与版本线索。
- **“有命令/有字段”不等于用户可用**：本报告专门区分数据模型、入口、渲染/持久化闭环和导出保真。

### 差距等级

| 等级 | 含义 |
| --- | --- |
| **G0 已对齐 / 无可感知功能差距** | 主流程及关键分支已实现；最多是平台交互差异，不算功能缺口 |
| **G1 小差距** | 功能存在且可用，但选项、快捷操作或细节少于 XMind，补齐成本通常较小 |
| **G2 中等差距 / 仅简化版** | 核心路径存在但控制粒度、覆盖面或工作流完整性明显不足；需要深化而非从零建设 |
| **G3 大差距 / 关键能力缺位或闭环未完成** | 没有该能力，或只有数据模型/入口而无法端到端完成 XMind 对应任务 |
| **G4 范围外 / 不建议对标** | 与 Obsidian 本地知识管理插件定位不同，或依赖云/团队/独立产品战略 |

### NewMind 状态标签

- **已实现**：当前代码存在从交互/命令到模型、渲染或持久化的闭环，且相关测试名有所覆盖（运行情况见限制）。
- **只有简化版 / 基本可用**：主路径可用，但范围、交互或输出深度有限。
- **有数据模型或入口，UI/闭环不完整**：结构或命令存在，但用户不能完整操作，或结果不进入渲染/导入导出。
- **确实没有**：未发现对应模型、命令、界面或处理分支。

## 3. 对比矩阵（能力域）

> 下列 XMind 功能来源均为官方用户指南/官方 changelog。官方指南是现行桌面版文档；其中基础主题、结构、关系线、外框、概要、标注、样式体系等也由旧盘点 2026-12-01 的 26 时期抓取记录佐证其早在 26 已存在。对仅 27 才出现的云/AI/新交互不在矩阵中当作 26 缺口。

| 能力域 | XMind 26 桌面版状态（官方来源） | NewMind 2.0 当前状态（源码/测试） | 差距 | 优先级判断 |
| --- | --- | --- | --- | --- |
| **核心主题编辑**：新增同级/子级/父级、编辑、删除、折叠、复制粘贴、撤销重做、缩放/平移/适应 | 中心/主干/分支/浮动/概要主题；Enter、Tab、Ctrl+Enter 等（[Topics](https://xmind.com/user-guide/topic-editing-new)） | **已实现**。命令处理、编辑框、撤销重做、折叠徽标、多选拖拽、自动滚动均有；集成测试覆盖拖动整组移动且只产生一步撤销、折叠、父级插入、快捷键映射等（`tests/view-integration.test.ts`、`tests/keymap.test.ts`、`tests/drop-target.test.ts`） | **G0** | 停止重复建设；只做回归保护 |
| **多画布 / Sheet** | 一个文件多个 Sheet，新建、切换、重命名、删除、复制/移动等（[Sheets](https://xmind.com/user-guide/sheet-new)） | **已实现核心**。新建/删除/重命名/切换、活动 Sheet 持久化、XMind 多 Sheet 导入导出；测试“多 Sheet：新建后出现 Tab，切换活动画布，保存为 sheets 数组”“keeps multiple sheets and active sheet” | **G0–G1**（Sheet 复制/排序/由主题生成等管理动作较少） | 低优先；按真实需求补管理动作 |
| **画布结构** | 多种结构、方向、同图不同分支混用结构，属核心卖点（[Structures](https://xmind.com/user-guide/structure-new)） | **只有简化版**。四种：右逻辑图、左逻辑图、思维导图、向下组织结构图 + 紧凑布局；模型每 Sheet 一个 `structure`，没有分支级混用（`src/model/document.ts:133-145`；`src/view/newmind-view.ts:944-963`；`src/layout/layout-chart.ts:415-496`） | **G2** | 中期；先补需求最高的少量结构/分支局部方向，不追求数量对齐 |
| **主题文字格式** | 字体、字号、颜色、粗斜下划线删除线、对齐、大小写、片段级富文本；可批量更新样式（[Text & Formatting](https://xmind.com/user-guide/text-new)、[Style](https://xmind.com/user-guide/style-new)） | **只有简化版**。`TextSpan` 有粗/斜/下划线/删除线/颜色/高亮/字号/字体字段（`src/model/document.ts:4-14`），渲染含 `spans`/`noteSpans`；但 UI 格式栏只有 B/I/U/S、5 个预置文字色、默认色、左/中/右对齐（`src/view/newmind-view.ts:279-315,783-819`），没有字号/字体/高亮拾色器/大小写；对齐只写 `style.align` | **G2** | **近期高价值**；跟随样式系统一起做，避免两套文字属性 |
| **主题外观样式**：形状、填充、边框、字体、快速样式、复制/更新样式 | 官方指南称 Topic 最多 31 种形状，可改填充、边框、文字；支持 Quick Style、Copy/Paste/Reset Style、批量更新到同层或子树（[Style](https://xmind.com/user-guide/style-new)、[Quick Style](https://xmind.com/user-guide/quick-style-new)、[Update Style](https://xmind.com/user-guide/update-style-new)） | **有数据模型，UI/闭环不完整**。`TopicStyle` 仅含 rounded/rect/ellipse 三种形状及 fill/textColor/borderColor/borderWidth/fontFamily/fontSize/fontWeight/align（`src/model/document.ts:16-26`）；属性面板没有这些输入项（`src/view/newmind-view.ts:840-1032`）；`src/layout/layout-chart.ts` 不读 `node.style`，场景构建仍按固定主题外观；快速样式/复制样式/批量更新确实没有 | **G3** | **P0 最高**：先让已有字段在画布/SVG/PNG 真正生效并开基础面板，再做快速样式 |
| **全局主题 / 骨架 / 背景 / 配色** | 骨架、配色方案、背景色、全局字体、分支线宽、渐变线宽、导图样式、自定义主题（[Skeleton](https://xmind.com/user-guide/skeleton-new)、[Color Theme](https://xmind.com/user-guide/color-theme-new)、[Custom Themes](https://xmind.com/user-guide/custom-themes-new)） | **只有简化版**。内置 5 套骨架：经典深色/经典浅色/活力/单色/海洋（`src/model/themes.ts:17-63`）；面板可选骨架、三种全局字体、中心字号、分支线宽（`src/view/newmind-view.ts:965-1031`）。模型虽有 `background`、`branchPalette`、`lineTaper`，但无相应编辑 UI；`lineTaper` 未被 `resolveTheme` 采用（`src/model/themes.ts:73-89`）；不能保存/导入自定义主题 | **G2** | 近期做“背景/自定义配色”小闭环；自定义主题库放中期 |
| **关系线 / 外框 / 概要 / 标注 / 浮动主题** | 五类均为一等对象，可添加文字并分别调形状、线条、箭头、填充、颜色；关系线端点/线型丰富；外框/概要支持范围与样式（[Relationship](https://xmind.com/user-guide/relationship-new)、[Boundary](https://xmind.com/user-guide/boundary-new)、[Summary](https://xmind.com/user-guide/summary-new)、[Callout](https://xmind.com/user-guide/callout-new)、[Floating Topic](https://xmind.com/user-guide/floating-topic)） | **语义层已实现，样式层仅基本可用**。模型含 `Relationship`（含控制点、箭头等）、`Boundary`、`Summary`、`callout`、`floating`（`src/model/document.ts:70-145`）；右键菜单/命令可创建（`src/view/newmind-view.ts:1705-1788,1796-1826`）；`src/render/scene.ts:289-475` 有各自的场景构建；测试含关系线/外框/概要/标注等集成场景（`tests/view-integration.test.ts`）。但编辑/样式 UI 基本没有，线型/外框填充/虚线等仅部分进入 XMind 导出（`src/model/xmind.ts:154-227`） | **G0（有没有）→ G2（精不精）** | 不重做对象模型；近期只需给关系线文字/颜色/线型、外框文字等最小样式入口 |
| **标记 / 标签 / 待办 / 编号** | 内置多组标记及自定义标记/图标；标签可排序与高亮同类；待办含完成状态与进度，Task 更完整；编号支持分级（[Marker](https://xmind.com/user-guide/marker-new)、[Label](https://xmind.com/user-guide/label-new)、[To-Do](https://xmind.com/user-guide/to-do)、[Numbering](https://xmind.com/user-guide/numbering-new)） | **已实现基础 / 简化版**。标记按钮组、逗号分隔标签、单主题 `todo` 记录、编号 `none/arabic/alpha/roman`；测试“属性面板可切换标记、标签、待办与编号”。没有多组自定义图标、标签自动排序/同类高亮、子待办完成百分比与过滤；`tiered/startAt` 有模型但 UI 不提供，XMind 导出只写 pattern | **G1–G2** | 中低；若要突出知识管理，优先做标签筛选/链接，而非完整 Task 系统 |
| **备注** | 富文本备注，支持列表、粗斜下划线等（[Notes in XMind](https://xmind.com/user-guide/note-new)） | **只有简化版**。纯文本多行弹窗，提示“备注只保存纯文本，可以换行”（`src/view/note-modal.ts:21-23`）；`NotesOverviewModal` 汇总所有带备注主题并可点击返回（`src/view/notes-overview-modal.ts:9-47`）；备注不渲染富文本，XMind 导入富文本也转纯文本（`src/model/xmind.ts:299-309`） | **G2** | **近期中高价值**：Obsidian 插件应把备注做成原生 Markdown/内嵌笔记体验，这是差异化而非追平成本 |
| **图片 / 附件 / 音频 / 公式** | 本地图片可选/拖入/缩放；附件为独立对象；语音备注支持桌面录音、播放、另存；公式输入 LaTeX 并渲染，可双击编辑/调大小（[Images](https://xmind.com/user-guide/pic-new)、[Attachments](https://xmind.com/user-guide/attachment-new)、[Audio Notes](https://xmind.com/user-guide/audio-note-new)、[Equations](https://xmind.com/user-guide/equation-new)） | **有模型/入口，UI 很不完整**。`src/model/document.ts:50-68` 支持 image/attachment/audio/equation；右键与命令均已注册；但 `editLink`、`addImage`、`addAttachment`、`addAudio`、`editEquation` 主要是 `TextPromptModal` 手输路径或公式文本（`src/view/newmind-view.ts:1418-1465`），没有本地文件选择器、拖入/缩放手柄、录音或公式排版预览；渲染层有媒体徽标/公式文字，XMind 导出仅图片获保留，附件/音频/公式会警告省略或降级（`src/model/xmind.ts:104-125`） | **G2–G3**（对象有了，深度和闭环不足） | 图片/附件近期做选择器与基本缩放即可；录音/公式/专属编辑器放中期或不做 |
| **超链接** | 网页、主题、本地文件、本地文件夹四类（[Hyperlinks](https://xmind.com/user-guide/link-new)） | **只有简化版**。单一 `link` 字符串，经弹窗输入 URL 或路径；点击用 `window.open`，非 `xap:` 外部链接导入只保留字符串（`src/view/newmind-view.ts:1418-1426,1467-1469`；`src/model/xmind.ts:346-358`） | **G2** | 中期做 Obsidian 内部链接/块引用更强于复制四类链接 |
| **查找替换 / 主题筛选** | 查找面板可展开替换，支持全词、大小写、范围；按 Marker/Label/Task 高亮过滤主题（[Find & Replace](https://xmind.com/user-guide/find-and-replace-new)、[Topic Filtering](https://xmind.com/user-guide/topic-filtering-new)） | **只有简化版**。自建查找条有匹配计数、上一个/下一个、替换、替换全部、“仅显示匹配分支”（`src/view/newmind-view.ts:1034-1089`）；匹配范围仅主题文字/备注子串，替换全部只改主题文字（`src/view/newmind-view.ts:1335-1374`）；过滤只是把非匹配/非祖先节点淡显，不是真正隐藏或按语义筛（`src/view/newmind-view.ts:1376-1399`） | **G2** | 中期中优先：先做大小写/全词/范围与只读筛选，再考虑批量替换备注 |
| **Outliner 大纲** | 专门的大纲工作区，可在树形/缩进大纲中高效录入、折叠、移动、拖拽、修改、搜索（[Outliner](https://xmind.com/user-guide/outliner-new)） | **入口已有，最小实验版**。命令与工具栏打开模态框；每一行是 `input`，只支持输入改文字、Tab/Shift+Tab 调整父子、Enter 跳下一行，没有新增/删除/折叠/拖拽/搜索/批量样式（`src/view/outliner-modal.ts:17-76`）；模型有独立的 `outlineRows/indentTopic/outdentTopic/pitchFrames`（`src/model/outliner.ts:41,68,83,99`），Markdown/OPML 双向大纲转换也存在（`src/model/outline-formats.ts:21,32,75,116`） | **G3（体验）**，但底座已有 | 中期高优先（若目标是知识录入）；不要重写底层树操作，升级为持久化侧栏/可编辑大纲 |
| **Pitch 演示 / Zen 专注** | Pitch 把导图变成演示文稿，支持多页、主题、转场等；Zen 隐藏干扰专注画布（[Pitch](https://xmind.com/user-guide/pitch-mode-new)、[Zen](https://xmind.com/user-guide/zen-mode-new)） | **入口已有，演示基本不可用**。`src/view/pitch-modal.ts:54-76` 只是文字卡片 + 上一页/下一页/左右键；没有画布图形、分页编排、主题/转场、全屏或演讲者工具。Zen 仅切换 `newmind-zen` 类并聚焦画布（`src/view/newmind-view.ts:1304-1308`） | **G3（Pitch） / G2（Zen）** | **低优先**：Obsidian 内可改走 Markdown 幻灯片集成或明确标实验；不值得为追平而重造演示引擎 |
| **缩放 / 适应 / 导航辅助** | 缩放百分比、适应、居中、主题统计、导航面板、只显示当前分支、按层折叠等（[Zoom](https://xmind.com/user-guide/zoom-in-out-new)、[Fold/Unfold](https://xmind.com/user-guide/fold-unfold-subtopic-new)、[Topic Count](https://xmind.com/user-guide/topic-count-new)） | **核心视图已对齐，辅助信息较少**。工具栏已有缩放减/百分比/加、适应、居中，键盘缩放、选中节点滚入视野（`src/view/newmind-view.ts:244-250,1862-1964`）；折叠、悬停或选中父主题时，`src/render/scene.ts:157-159` 显示 `+`/`−` 圆形折叠徽标（不是 XMind 式数字计数）；没有主题/字数统计、导航面板、按层折叠或缺省视图。集成测试覆盖缩放/适应/折叠 | **G0–G1** | 低优先；主题/字数统计属小投入提质感 |
| **XMind `.xmind` 导入导出** | XMind 26 原生保存多 Sheet、样式、主题富文本、媒体、结构、概要、联系等完整格式；桌面版支持多种导入导出格式（[Import](https://xmind.com/user-guide/import-new)、[Export](https://xmind.com/user-guide/export-new)） | **仅语义子集往返，关键保真不足**。导出含多 Sheet/主题/纯文本备注/标签/标记/图片/基本关系与外框/概要；附件/音频/公式/主题富文本被警告降级或省略（`src/model/xmind.ts:85-152,231-297`）。导入只读纯文本备注、背景色，忽略绝大多数主题/线/框样式（`src/model/xmind.ts:299-451`）；**单 Sheet 返回路径未带关系线/外框/浮动主题/theme（`src/model/xmind.ts:556-567`）**，多 Sheet 才保留（`:569-578`） | **G2 保真 / G3 单 Sheet 数据丢失风险** | **P0 修复单 Sheet 丢失；P1 提升常用样式/备注保真并补回归测试** |
| **通用格式导入导出 / 打印** | PNG/JPEG/SVG/PDF/Markdown/Word/Excel/PowerPoint/OPML/TextBundle 等，可选整个文件或当前画布、倍率、透明背景、版式、分支导出等（官方指南入口：[Export](https://xmind.com/user-guide/export-new)、[Print](https://xmind.com/user-guide/print-new)） | **只有简化版**。已支持 `.xmind`、Markdown/OPML 大纲导入导出、SVG/PNG 导出、浏览器打印（`src/view/newmind-view.ts:1110-1251`、`src/model/outline-formats.ts:21,32,75,116`）；PNG 仍由 SVG 转位图，打印是打开新窗口输出单个 SVG；无 PDF/JPEG/Word/Excel/PPT、倍率/透明/版式/分支范围选项 | **G2** | PDF/多倍率 PNG/当前分支导出为 P1–P2；Office 导出非近期重点 |
| **任务 / Gantt / Zone / 模板库 / 智能参考线 / 高级布局** | 任务管理、甘特图、分区、模板、智能辅助线、分支自由定位/主题重叠等高级能力（[Gantt](https://xmind.com/user-guide/gantt-chart)、[Task](https://xmind.com/user-guide/task)、[Zone](https://xmind.com/user-guide/zone)、[Advanced Layout](https://xmind.com/user-guide/advanced-layout-new)、[Templates](https://xmind.com/user-guide/create-new)） | **确实没有**对应完整实现；NewMind 只有基础紧凑布局、静态布局算法与拖拽落点目标（`src/layout/drop-target.ts`、`src/layout/drop-geometry.ts`）。`todo` 只是单主题勾选，不是任务系统 | **G3/G4（按能力）** | 低优先或不作 26 期目标；优先服务知识整理而非项目管理 |
| **快捷键自定义 / 偏好设置** | 设置内可按分类搜索命令并重绑快捷键（[Shortcuts](https://xmind.com/user-guide/preferences-shortcuts-new)） | **只有固定映射**。`src/view/keymap.ts:12,149,178,202` 定义平台识别与匹配；没有插件内重绑面板。Obsidian 命令面板本身可让用户为注册命令配置热键，但内部画布编辑键并非都可配置 | **G1–G2** | 低优先；先补齐常用命令注册，必要时提供只读快捷键表 |
| **协作 / 评论 / 团队空间 / SSO / Gallery / 云同步 / 文件加密与合并** | XMind 提供协作、评论、团队、分享、密码、文件合并等（[Collaboration](https://xmind.com/user-guide/sharing-and-collaborating)、[Password](https://xmind.com/user-guide/set-password-new)、[Merge Files](https://xmind.com/user-guide/merge-xmind-files-new)） | **范围外或确实没有**。NewMind 不做账号/云端；本地同步、备份、历史可由 Obsidian 生态承担。密码、XMind 文件合并、XMind 缓存恢复不以相同形式存在 | **G4** | 明确声明非目标；密码/团队协作不做，合并文件视用户数据迁移需求再议 |
| **AI 能力（XMind 26 已有 AI；27 继续迭代 Agent 等）** | 官方 AI 功能页与指南列出 AI 生成/改写/头脑风暴等（[XMind AI](https://xmind.com/features/ai-mind-map)、[AI 指南入口](https://xmind.com/user-guide/xmind-ai)） | **确实没有内置 AI**。插件只有本地编辑与导入导出；这不影响离线核心价值 | **G4（产品边界）** | 不纳入功能追平；如未来做，应是可选、本地/用户自配模型的 Obsidian 侧增强 |

## 4. 已对齐或已落地、绝不能再说“没有”的能力

这一节专门纠正旧盘点会造成的误导。以下能力今日均已有实际代码路径：

| 能力 | 当前实现证据（不要再按 v1 立项） |
| --- | --- |
| 多 Sheet | 新建、删除、双击重命名、切换、活动 Sheet 持久化、导出多 Sheet；见 `src/view/newmind-view.ts:1487-1584`、`src/model/xmind.ts:231-297`；测试名“多 Sheet：新建后出现 Tab，切换活动画布，保存为 sheets 数组” |
| 关系线、外框、概要、标注、浮动主题 | 模型、命令、右键菜单、场景构建已有：`src/model/document.ts:98-119`、`src/view/newmind-view.ts:1705-1788,1806-1818`、`src/render/scene.ts:289-475` |
| 标记、标签、待办、编号 | 属性面板真实交互，`src/view/newmind-view.ts:849-936`；测试名“属性面板可切换标记、标签、待办与编号” |
| 富文本基础 | `src/model/rich-text.ts:1-205`；格式栏 B/I/U/S/颜色/对齐，`src/view/newmind-view.ts:279-315`；渲染读取 spans，`src/render/scene.ts:196` 起 `textLines`；测试文件 `tests/rich-text.test.ts` |
| 图片 / 附件 / 音频 / 公式入口 | 右键菜单与命令注册，模型/渲染/属性存储存在；`src/view/newmind-view.ts:1418-1465`、`src/main.ts:172-226`。注意：是基础入口，不等于完整成熟 |
| 查找替换、备注总览、大纲、演示、Zen 入口 | 分别见 `src/view/newmind-view.ts:1034-1089`、`src/view/notes-overview-modal.ts`、`src/view/outliner-modal.ts`、`src/view/pitch-modal.ts`、`src/view/newmind-view.ts:1304-1308` |
| Markdown / OPML 大纲导入导出与 SVG/PNG 导出 | `src/model/outline-formats.ts`、`src/view/newmind-view.ts:1194-1233`、`src/main.ts:304-312`；旧盘点称“不解析大纲”“导出无”均已过时 |
| 拖拽重排、多选、拖拽预览、自动滚动与冲突处理 | `src/layout/drop-target.ts`、`src/layout/drop-geometry.ts`、`src/model/drag-preview.ts`、`src/view/newmind-view.ts:2183-2625`；测试名“多选后拖动其中一个，整组按原顺序移动，并且只产生一步撤销”“拖动中显示原色半透明跟手卡、整层淡影和小胶囊，整图不重排，松手才落位”“冲突后可以显式选择用画布内容覆盖磁盘” |
| v1 安全迁移与严格校验 | `src/model/file-format.ts:15-69`、`src/model/document.ts:1125`；测试名“打开 v1 文件后首次保存先写 .bak 再升级为 v2”“损坏文件只读报错，不写盘”；`tests/xmind.test.ts` 覆盖基本 XMind 往返 |

## 5. 真实差距与优先级分组

### 5.1 最近该补的（Now：高价值、可利用现有底座）

#### P0-1 样式系统闭环：先让已有模型“看得见、改得到”

- **事实**：当前数据模型比 UI 走得远：`TopicStyle`、`TextSpan`、`LineStyle`、`BoundaryStyle`、`ThemeSettings` 等已定义，但 `layout-chart.ts` 不消费 `node.style`，格式栏只切文字对齐，属性面板没有主题填充/边框/形状/字号等入口（见矩阵与证据行）。这意味着用户即使通过旧数据或外部文件拿到这些字段，也看不到应有的画布效果，更无法用 UI 创建。
- **为何是最大真实差距**：XMind 26 的核心体验不是“能把字写上去”，而是用颜色、形状、填充、字体和线型建立视觉层级；官方对主题、关系线、外框、概要、标注都有完整样式体系（[官方样式指南](https://xmind.com/user-guide/style-new)）。NewMind 当前更接近“有完整结构骨架、外观基本固定”的编辑器。
- **建议的投入顺序（调研建议）**：
  1. 先做**渲染消费与读回验证**：逐主题 fill/textColor/border/shape/fontSize/fontWeight/align、文本 spans 字体/字号/高亮，保证编辑画布、导出 SVG、导出 PNG 视觉一致；建立样式渲染快照/单元测试。
  2. 再做**最小但完整的面板**：主题填充/文字色/边框/三种现有形状/字号/加粗开关/对齐，复用已有字段，避免扩展模型前先铺 UI。对齐 bug 随此关闭。
  3. 随后做**快速样式/复制粘贴样式/批量更新到同层或子树**（P2 级增量），利用 `ChartStore` 命令统一走撤销栈；XMind 功能见 [Quick Style](https://xmind.com/user-guide/quick-style-new)、[Copy & Paste Style](https://xmind.com/user-guide/copy-paste-style-new)、[Update Style](https://xmind.com/user-guide/update-style-new)。
- **不要做**：不要先重写布局引擎或先堆 31 种形状；先把 3 种形状和核心 6–8 个属性做端到端闭环。

#### P0-2 修复/验证 XMind 导入的单 Sheet 数据丢失，并建立保真分级

- **事实**：`importXMind` 在单 Sheet 时返回的对象仅含 `version/root/structure/compact`，没有 `relationships/boundaries/floating/theme`（`src/model/xmind.ts:556-567`）；而同样的数据在多 Sheet 返回中会被保留（`:569-578`）。这是静态阅读结论，本次因 Vitest 环境限制未运行复现，但代码路径非常明确，应作为最高优先级的回归调查项。
- **相邻的静态发现**：导入关系线时 `properties` 实际是 record，却把整个 `record.style.properties` 对象传给只接受字符串的 `textOf`（`src/model/xmind.ts:42-44,500-508`），导致 `line-color` 写入空值，关系线颜色仍可能导入丢失；即使修复单 Sheet 返回结构，也要一起覆盖此路径。
- **为何重要**：从 XMind 导入一个带联系线/外框/浮动主题的单画布文件是常见路径；静默丢失比明确提示降级更伤信任。
- **建议**：先写最小 `.xmind` fixture 回归测试确认当前行为，再统一单/多 Sheet 的规范化返回结构；同时在 UI 中把“导入成功”与“有内容降级”区分出来，展示结构化的不支持清单，而不是只在底层 `warnings` 累积。

#### P1-1 常用的 XMind 往返保真与降级显式化

- **现状**：导出附件/音频/公式/主题富文本会降级或省略，关系线/外框样式仅少量字段进入 XMind（`src/model/xmind.ts:104-125,154-227`）；导入只读纯文本备注、背景色、少量结构，问题不是“完全没有导入导出”，而是**能力只覆盖一个子集**（矩阵与 `src/model/xmind.ts:299-451`）。
- **建议**：先列“高频且低成本”的保真清单：主题填充/文字色/边框/形状、关系线颜色/线型与文字、外框填充/线型、备注 Markdown/HTML 基础格式、编号 tiered 等；对附件/音频/公式/自定义结构明确在 UI 显示“已导出但降级/未导出”，不要静默。为每个承诺字段加往返测试，避免再出现只测试基础集合而漏数据结构的情况。
- **投入产出**：高。它同时服务用户信任和差异化（本地可携带、可迁移），比补一个低频 XMind 面板更值得先做。

### 5.2 中期（Next：深化已有简化版或发挥 Obsidian 优势）

| 优先级 | 方向 | 现状与为何值得做 | 投入量级（定性） |
| --- | --- | --- | --- |
| **P1** | **备注升级为 Obsidian 原生 Markdown 备注** | 现在是纯文字弹窗 + 简单汇总（`src/view/note-modal.ts:21-23`、`src/view/notes-overview-modal.ts:29-47`）。与其复刻 XMind 富文本编辑器，不如让备注可渲染 Markdown、双链、嵌入笔记、代码块并在汇总中预览；这与库内知识流一致。注意同时决定 XMind 导入的 HTML→Markdown 策略和原生 `.md` 兼容 | 中；收益/差异化最高之一 |
| **P1** | **大纲（Outliner）从弹窗输入框升级为可持久编辑视图** | 已有 `outlineRows/indentTopic/outdentTopic` 底座和 Markdown/OPML 转换（`src/model/outliner.ts`、`src/model/outline-formats.ts`），但 UI 仅 78 行最小实现（`src/view/outliner-modal.ts`）。可先补新增/删除/折叠/拖拽/搜索，再考虑挂到侧栏；不必重造数据层。对大量文字录入型用户，回报远高于 Pitch/Zen | 中 |
| **P1** | **搜索与筛选 2.0** | 当前仅子串查找 + 淡显（`src/view/newmind-view.ts:1335-1399`）。先补大小写/全词/范围、备注内替换的选择、按标签/标记/待办筛选与真正隐藏/隔离；再借助 Obsidian 全局搜索补足库级查找。XMind 的对应能力见 [Find & Replace](https://xmind.com/user-guide/find-and-replace-new)、[Topic Filtering](https://xmind.com/user-guide/topic-filtering-new) | 小到中 |
| **P1–P2** | **本地媒体与超链接的“选择器体验”** | 当前图片/附件/音频只是手输库内路径，图片在画布中可显示但缺 UI 尺寸/替换管理（`src/view/newmind-view.ts:1418-1465`）。补文件选择、拖放导入、缩放/重置、链接校验、Obsidian `[[笔记]]` 内链跳转，成本远低于做录音和 LaTeX 编辑器；公式和录音可后置 | 小到中 |
| **P2** | **全局外观与更多结构的按需扩展** | 已有 5 套骨架和少量全局设置（`src/model/themes.ts`、`src/view/newmind-view.ts:965-1031`）。可补背景色、自定义调色板、渐变线宽真正生效、全局字体列表与紧凑/均衡选项；结构先调研目标用户，再补 1–2 种高频结构或分支级方向，不追 XMind 的“全结构库”。官方入口：[Skeleton](https://xmind.com/user-guide/skeleton-new)、[Color Theme](https://xmind.com/user-guide/color-theme-new)、[Background](https://xmind.com/user-guide/background-color-new)、[Branch Line Width](https://xmind.com/user-guide/branch-line-width-new)、[Structures](https://xmind.com/user-guide/structure-new) | 中 |
| **P2** | **导出选项与分享友好输出** | 已有 SVG/PNG/打印与 Markdown/OPML（`src/view/newmind-view.ts:1194-1251`）。优先补 PDF 或高倍率 PNG、透明背景、导出当前分支、打印分页；这些比 Office 三件套更高频且与画布渲染修复直接复用。XMind 选项见 [Export](https://xmind.com/user-guide/export-new)、[Print](https://xmind.com/user-guide/print-new) | 小到中 |
| **P2** | **标签/待办的轻量增强** | 当前标签只是字符串、待办只是单主题布尔值（`src/model/document.ts:86-94`、`src/view/newmind-view.ts:869-936`）。标签筛选、同标签高亮、统计已完成子待办比完整 Task/Gantt 更符合插件定位；分级编号与 `startAt` 也有模型收益 | 小 |

### 5.3 低优先或不做（Later / No）

| 方向 | 判断与理由 | 证据 |
| --- | --- | --- |
| **完整 Pitch 演示引擎** | NewMind 只有文字卡片式 Pitch（`src/view/pitch-modal.ts:54-76`），而 XMind 的 Pitch 是成熟演示能力（[Pitch Mode](https://xmind.com/user-guide/pitch-mode-new)）。重造排版、动画、演讲者视图成本高且与 Obsidian 的插件生态重叠。建议保留为轻量“按主题走查”并明确命名/预期，或与 Markdown 幻灯片插件协作；不列为追平 KPI | 投入产出低；除非用户研究显示演示是核心购买理由 |
| **完整任务管理 / Gantt / Zone / Task 导出** | XMind 已有独立任务面板、甘特图、分区等（[Task](https://xmind.com/user-guide/task)、[Gantt](https://xmind.com/user-guide/gantt-chart)、[Zone](https://xmind.com/user-guide/zone)）。NewMind 的 `todo` 仅布尔字段，差距是产品维度而非一个控件；需要项目排期/资源的人应使用专门工具 | 中高成本、偏离知识管理；除轻量待办增强外不做 |
| **自定义骨架/主题库、贴纸插画库、模板市场** | 当前五套内置骨架（`src/model/themes.ts:17-63`），没有自定义主题存储、模板库或贴纸体系；属于内容生态建设，先有基础样式与用户量再考虑 | 低优先；先做背景/调色板等基础，不做素材库 |
| **Word/Excel/PowerPoint/TextBundle/图片 OCR/思维导图多格式导入、XMind Gallery、文件加密/合并** | 官方导出/导入矩阵丰富（[Import](https://xmind.com/user-guide/import-new)、[Export](https://xmind.com/user-guide/export-new)），但大多低频或生态绑定；加密格式级功能风险高，Obsidian 侧已有同步/备份可替代 | 不做/按需求再议 |
| **实时协作、评论、团队/空间/SSO、网盘分享** | XMind 的这些能力与账号云服务绑定，非本地离线插件职责；Obsidian Sync/Publish 或共享库可承担不同场景 | **明确非目标 G4** |
| **完整复制 XMind AI 助手** | 26/27 的 AI 能力是另一条产品线。NewMind 若做，应是可插拔、可选且不破坏本地文件格式的增强，不能作为“26 功能对齐”的前置条件 | 范围外/另立产品判断 |

## 6. NewMind 的差异化机会（作为 Obsidian 插件）

以下是基于当前代码与 Obsidian 定位的建议方向，不是现状宣称：

1. **原生知识网络而非孤立导图**：目前 `link` 仍是单字符串、备注是纯文本（`src/model/document.ts:78-102`）。把主题/备注接到 Obsidian 双链条目、块引用、嵌入笔记、标签与库级搜索，能提供 XMind 作为独立桌面应用难以替代的价值。XMind 的“链接”是导图内/本地资源跳转，不等同于 Obsidian 的双向链接和知识图谱。
2. **Markdown 可携带性做成显性卖点**：当前原生文件是带 `newmind: true` 的 Markdown 包裹 JSON（`src/model/file-format.ts:15-56,75-94`），已有 Markdown/OPML 大纲导入导出（`src/model/outline-formats.ts`）与 v1→v2 安全迁移（`src/model/file-format.ts:58-68`）。继续做好纯文本可读、版本迁移、Git diff 友好与大纲/导图双向同步，比实现全部 Office 导出更能建立长期信任。注意：JSON 包裹虽在 `.md` 内，但不是随手可读的大纲 Markdown；这是可改进的体验空间。
3. **本地优先、无账号、可审计**：当前没有网络依赖或账号系统（运行依赖只有 `fflate`，见 `package.json`），适合隐私敏感的本地知识库；应与云协作明确区隔，而不是拿弱项硬碰。
4. **同一工作区的“导图—大纲—备注”闭环**：已有底层 Outliner、Notes Overview、Markdown/OPML 转换基础（`src/model/outliner.ts`、`src/view/notes-overview-modal.ts`、`src/model/outline-formats.ts`）。优先把它们打通为 Obsidian 内的输入/整理流，比复刻 Pitch 更有阶段回报。
5. **轻量可视化样式模板而非素材库**：在样式闭环后，可做少量针对知识管理的高质量骨架（如经典深色/浅色/活力/单色/海洋已存在，见 `src/model/themes.ts:17-63`）并与 Obsidian 主题色联动；这是低成本差异化，不需要 31 种形状或贴纸市场。

## 7. 与旧盘点的冲突 / 过时之处

旧文档 [`docs/research/xmind-26-feature-inventory.md`](docs/research/xmind-26-feature-inventory.md) 是历史记录，本报告不覆盖它；但若直接引用其 NewMind 列会严重低估当前实现。

| 旧盘点位置 | 旧说法（v1 基线） | 当前源码事实 | 差异性质 |
| --- | --- | --- | --- |
| [`旧盘点:62`](docs/research/xmind-26-feature-inventory.md#L62) | NewMind v1 = 向右逻辑图、单画布、纯文本、无联系人/外框/概要/标注 | 当前 `manifest`/`package` 为 2.0.0；多 Sheet、四种结构、关系线/外框/概要/标注/浮动主题均有模型与入口 | **整段基线过时** |
| [`旧盘点:81-84`](docs/research/xmind-26-feature-inventory.md#L81-L84) | 多 Sheet 无；结构仅向右逻辑图；主题无父级/浮动/概要；文本纯文本 | 多 Sheet 与四种结构已实现；父级插入命令、浮动/概要主题已注册；片段级 B/I/U/S/颜色富文本存在 | **多数已落地**；富文本仍缺字体/字号/高亮等完整能力 |
| [`旧盘点:85-93`](docs/research/xmind-26-feature-inventory.md#L85-L93) | 关系/外框/概要/标注/标签/图片/浮动主题均标“无” | 对应模型、右键菜单、命令、渲染场景/属性面板已有；`tests/view-integration.test.ts` 有相关集成用例名 | **过时**；现状是“有但简化”，不是“没有” |
| [`旧盘点:99-110`](docs/research/xmind-26-feature-inventory.md#L99-L110) | 标记/备注/待办/编号/附件/公式等多为“无/纯文本” | 标记/标签/待办/编号有面板；备注为纯文本弹窗；附件/公式/音频/图片有模型与手输入口 | **状态普遍过时**；但备注纯文本、编号分级/起始值未开放、附件/公式仅基础入口仍是实缺口 |
| [`旧盘点:118-134`](docs/research/xmind-26-feature-inventory.md#L118-L134) | 样式只有固定形状/配色；骨架/背景/全局字体等为无或部分继承 | 已有 5 套骨架、全局字体、中心字号、分支线宽，且布局实际消费背景/色板/字体/线宽（`src/model/themes.ts:17-89`、`src/layout/layout-chart.ts:287-394,552-553`）；但逐主题样式仍不渲染、无 UI，自定义主题/背景/调色板 UI 仍缺 | **部分过时，核心样式差距仍真实**；不能据旧表说“什么主题功能都没有”，也不能说“样式已齐” |
| [`旧盘点:140-145`](docs/research/xmind-26-feature-inventory.md#L140-L145) | 折叠仅单主题无徽标；查找替换无；备注总览无；缩放无百分比/快捷键 | 折叠、悬停或选中父主题时显示 `+`/`−` 圆形徽标（非数字计数）；查找替换条、备注总览、缩放控件/快捷键均已实现（但能力简化）；见 `src/render/scene.ts:157-159`、`src/view/newmind-view.ts:244-250,1034-1089,1335-1399,1862-1964`、`src/view/notes-overview-modal.ts` | **过时**；真实差距转为高级搜索选项/语义筛选等 |
| [`旧盘点:153-163`](docs/research/xmind-26-feature-inventory.md#L153-L163) | 导入无，导出无，Markdown 大纲不解析 | 已支持 XMind/Markdown/OPML 导入，XMind/Markdown/OPML/SVG/PNG 导出与打印（`src/view/newmind-view.ts:1110-1289`、`src/main.ts:282-312`） | **过时**；与 XMind 的差距转为保真度、格式覆盖和导出选项 |
| 旧盘点对 Pitch/Zen/Outliner 的“无”或早期判断（本文未逐行引用） | 视为缺失 | 当前已有最小入口（`src/view/pitch-modal.ts`、`src/view/outliner-modal.ts`、`src/view/newmind-view.ts:1292-1308`），但质量和深度不足 | 从“无入口”变为“入口已有、体验差距大” |

**关于 XMind 列本身**：旧盘点多数通用功能描述与现行 [官方用户指南](https://xmind.com/user-guide) 一致，但其版本数字（26.5.1107）和“当前本机”说法已过时；本次没有把旧盘点中每条细目原样抄成本报告结论，对关键比较项重新用当前官方指南/changelog 支撑，并把无法限定为 26.05 在线指南的部分标为现行指南证据。

## 8. 待核实项与证据限制

1. **测试未运行**：`npm test` 因环境 sandbox 拦截 esbuild 子进程启动而失败（`spawn EPERM`），因此本报告不声称任何用例“本次通过”。测试名仅作仓库已覆盖意图的线索；真实回归验证需在允许子进程或用户本机环境重新执行。
2. **未做 Obsidian 人工验收**：没有启动 Obsidian 逐项点击验证渲染/弹窗/导出。关于“样式未被渲染消费”“对齐仅写数据”“Pitch/Outliner 能力有限”等结论来自当前源码静态阅读；尤其“`node.style` 未进入 `layout-chart.ts`”属于全文件检索后判断，建议用一次运行时渲染测试确认。
3. **单 Sheet 导入丢失为静态发现**：`src/model/xmind.ts:556-567` 的返回字段缺失明确，但本次未构造 `.xmind` 实际复现，也未运行 `tests/xmind.test.ts`。需优先补单 Sheet 含联系线/外框/浮动主题/主题背景的往返用例确认；报告中不把它写成已动态复现的线上事故。
4. **XMind 版本归属限制**：本次官方指南在线抓取为 2026-12-21 的现行版，本机实际已是 27.01.05089；26.05.01107 的“最后一个 26 正式版”与发布日期由官方 changelog 核实，但并未逐一拿 26.05 安装包验证每项指南截图/交互。因此报告只把通用核心能力归入 26 基线，把明显属于后续迭代的 AI/云/新交互排除在“26 追平清单”之外。若要严格冻结到 26.05，需要 Download 官方旧版并逐项对照。
5. **XMind 私有格式未反编译**：官方不提供完整的 `.xmind` 序列化规范，报告只评价 NewMind 的导入导出代码覆盖范围，不推断 XMind 内部未公开字段的全部语义。XMind 导入只支持 `content.json` 的实现限制（`src/model/xmind.ts:454` 附近）可能影响旧格式/其他封装 `.xmind`，本次未核验具体版本兼容矩阵。
6. **未实测性能/大图规模/协作**：10k 主题性能、移动端（插件 `isDesktopOnly: true`）、SVG 导出在超大画布上的内存占用、打印分页质量均不在本次验证范围；不要据此给出性能优劣结论。
7. **旧盘点中的付费门槛/快捷键细节**未全部复核：例如 To-do 是否 Pro、平台快捷键差异、XMind 27 新增功能的具体套餐门槛，本报告没有把它们作为核心结论依据。

## 9. 来源清单

### 9.1 NewMind 仓库一手证据

- 版本/配置：[`manifest.json`](manifest.json)、[`package.json`](package.json)
- 数据模型：[`src/model/document.ts`](src/model/document.ts)（v2、节点/样式/关系/外框/Sheet 类型）
- 文件格式与迁移：[`src/model/file-format.ts`](src/model/file-format.ts)、`src/model/document.ts:1125` 附近
- 命令注册：[`src/main.ts`](src/main.ts)
- 视图/属性/查找/媒体/导出：[`src/view/newmind-view.ts`](src/view/newmind-view.ts)
- 富文本：[`src/model/rich-text.ts`](src/model/rich-text.ts)
- 场景渲染：[`src/render/scene.ts`](src/render/scene.ts)、[`src/render/svg-export.ts`](src/render/svg-export.ts)、[`src/render/svg-painter.ts`](src/render/svg-painter.ts)
- 布局与样式消费：[`src/layout/layout-chart.ts`](src/layout/layout-chart.ts)、[`src/layout/drop-target.ts`](src/layout/drop-target.ts)、[`src/layout/drop-geometry.ts`](src/layout/drop-geometry.ts)、[`src/model/themes.ts`](src/model/themes.ts)
- XMind 互导：[`src/model/xmind.ts`](src/model/xmind.ts)、[`tests/xmind.test.ts`](tests/xmind.test.ts)
- 大纲/演示/备注弹窗：[`src/model/outliner.ts`](src/model/outliner.ts)、[`src/model/outline-formats.ts`](src/model/outline-formats.ts)、[`src/view/outliner-modal.ts`](src/view/outliner-modal.ts)、[`src/view/pitch-modal.ts`](src/view/pitch-modal.ts)、[`src/view/note-modal.ts`](src/view/note-modal.ts)、[`src/view/notes-overview-modal.ts`](src/view/notes-overview-modal.ts)
- 测试文件：`tests/*.test.ts` 共 15 个（本次未能运行，见限制）；重点覆盖名称见正文
- 本机只读核验：`G:\program\Xmind` 安装目录的 exe 版本信息与 `resources\app.asar` 包信息（只读，未修改）
- 历史资料：[`docs/research/xmind-26-feature-inventory.md`](docs/research/xmind-26-feature-inventory.md)（旧盘点，仅作历史与线索，不作当前状态最终依据）

### 9.2 XMind 官方一手来源（访问日期 2026-12-21）

- 版本：[XMind Desktop Changelog](https://xmind.com/changelog)
- 指南索引：[XMind User Guide](https://xmind.com/user-guide)
- 主题与编辑：[Topics](https://xmind.com/user-guide/topic-editing-new)、[Text & Formatting](https://xmind.com/user-guide/text-new)、[Sheet](https://xmind.com/user-guide/sheet-new)、[Structures](https://xmind.com/user-guide/structure-new)、[Floating Topic](https://xmind.com/user-guide/floating-topic)
- 关系线/外框/概要/标注：[Relationship](https://xmind.com/user-guide/relationship-new)、[Boundary](https://xmind.com/user-guide/boundary-new)、[Summary](https://xmind.com/user-guide/summary-new)、[Callout](https://xmind.com/user-guide/callout-new)
- 样式与主题：[Style](https://xmind.com/user-guide/style-new)、[Quick Style](https://xmind.com/user-guide/quick-style-new)、[Copy & Paste Style](https://xmind.com/user-guide/copy-paste-style-new)、[Update Style](https://xmind.com/user-guide/update-style-new)、[Skeleton](https://xmind.com/user-guide/skeleton-new)、[Color Theme](https://xmind.com/user-guide/color-theme-new)、[Background Color](https://xmind.com/user-guide/background-color-new)、[Global Font](https://xmind.com/user-guide/global-font-new)、[Branch Line Width](https://xmind.com/user-guide/branch-line-width-new)、[Custom Themes](https://xmind.com/user-guide/custom-themes-new)、[Advanced Layout](https://xmind.com/user-guide/advanced-layout-new)
- 主题增强：[Marker](https://xmind.com/user-guide/marker-new)、[Label](https://xmind.com/user-guide/label-new)、[To-Do](https://xmind.com/user-guide/to-do)、[Task](https://xmind.com/user-guide/task)、[Numbering](https://xmind.com/user-guide/numbering-new)、[Notes](https://xmind.com/user-guide/note-new)、[Images](https://xmind.com/user-guide/pic-new)、[Attachments](https://xmind.com/user-guide/attachment-new)、[Audio Notes](https://xmind.com/user-guide/audio-note-new)、[Equations](https://xmind.com/user-guide/equation-new)、[Hyperlinks](https://xmind.com/user-guide/link-new)
- 浏览/大纲/演示：[Find & Replace](https://xmind.com/user-guide/find-and-replace-new)、[Topic Filtering](https://xmind.com/user-guide/topic-filtering-new)、[Fold/Unfold Subtopic](https://xmind.com/user-guide/fold-unfold-subtopic-new)、[Zoom In/Out](https://xmind.com/user-guide/zoom-in-out-new)、[Topic Count](https://xmind.com/user-guide/topic-count-new)、[Outliner](https://xmind.com/user-guide/outliner-new)、[Pitch Mode](https://xmind.com/user-guide/pitch-mode-new)、[Zen Mode](https://xmind.com/user-guide/zen-mode-new)、[Shortcuts](https://xmind.com/user-guide/preferences-shortcuts-new)
- 文件、任务与生态：[Import](https://xmind.com/user-guide/import-new)、[Export](https://xmind.com/user-guide/export-new)、[Print](https://xmind.com/user-guide/print-new)、[Gantt Chart](https://xmind.com/user-guide/gantt-chart)、[Zone](https://xmind.com/user-guide/zone)、[Create/Templates](https://xmind.com/user-guide/create-new)、[Sharing & Collaborating](https://xmind.com/user-guide/sharing-and-collaborating)、[Set Password](https://xmind.com/user-guide/set-password-new)、[Merge Xmind Files](https://xmind.com/user-guide/merge-xmind-files-new)
- AI：[XMind AI](https://xmind.com/ai)、[AI User Guide](https://xmind.com/user-guide/xmind-ai)

### 9.3 可作为“26 时期官方线索”的旧笔记（非最终证据）

- [`docs/research/xmind-26-feature-inventory.md`](docs/research/xmind-26-feature-inventory.md)：2026-12-01 抓取的 26.5.1107 历史盘点；其版本列已落后于 2026-12-21 的实机 27.01.05089，新旧冲突见第 7 节。

---

## 附：一页式投入建议

| 时间盒 | 建议重点 | 预期结果 |
| --- | --- | --- |
| **先做（Now）** | ① 主题/文字样式渲染闭环 + 最小面板；② 单 Sheet XMind 导入丢字段回归确认与修复；③ 明确 XMind 降级提示 | 把“已实现骨架”变成可信的编辑体验，消除数据丢失风险；这两项回报最高 |
| **接着做（Next）** | 备注 Markdown/Obsidian 原生化；Outliner 可编辑视图升级；查找/筛选；图片附件选择器；XMind 常用样式/备注保真；PDF/高倍率 PNG | 把插件从“基础可用”提升到日常愿用，并强化 Obsidian 差异化 |
| **以后按需求（Later）** | 更多结构/全局主题自定义、标签待办轻量增强、导出选项完善、快捷键偏好 | 依据真实用户反馈投入，不一次铺满 |
| **不做或明确范围外（No）** | 重造完整 Pitch、完整 Task/Gantt、贴纸模板市场、团队协作/评论/SSO/Gallery、复制完整 AI 助手 | 把资源留给本地知识管理核心；避免用 XMind 的功能数量当作唯一成功指标 |
