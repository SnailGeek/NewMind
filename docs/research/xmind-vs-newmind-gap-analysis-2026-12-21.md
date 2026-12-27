# NewMind 2.0 与 XMind 26/27 桌面版功能差距分析

> **状态**：2026-12-26 更新版（v9）。在 v8 基础上，纳入已完成的 P1-6 查找替换与主题筛选 2.0（大小写/全词/范围、标记/标签/待办筛选、真正隔离与返回全图出口）；P1 六张实现票全部完成，自动测试 335 项通过。P0 最终联合复验见 `docs/qa/xmind-style-interop-p0-final-2026-12-24.md`，旧版可由 Git 历史查看。
>
> **当前基线**：`dev` / `4b9c3a8`（与 `origin/dev` 同步并已推送；包含 `fad246f` 的 P0-1：保留单 Sheet XMind 导入数据并修复关系线颜色，以及 P0-2 真机验收报告和本差距文档的合入）。
>
> **问题**：当前 NewMind Obsidian 插件与 XMind 26/27 本地桌面版相比还差什么？后续改造按什么顺序投入？
>
> **性质**：源码、测试与官方资料交叉核对后的差距快照和投入建议，不是实施排期。XMind 的协作、团队、AI 等云能力不纳入追平目标。

## TL;DR

1. **主题样式已从“有模型没闭环”变为“最小闭环完成”。** 当前单个普通主题可显式设置 `fill`、`textColor`、`borderColor`、`borderWidth`、`shape`（圆角矩形/矩形/椭圆）、`align`，并进入布局、画布、选中/编辑/拖拽预览、SVG/PNG/打印输出、保存与撤销；XMind 导入导出也已接入这六项（[ADR](../adr/0001-topic-style-explicit-overrides.md)、[规格](../topic-style-mvp-spec.md)）。这是 **G2（剩余深度差距）**，不再是 G3 的闭环缺失。
2. **样式系统仍不是 XMind 完整样式体系。** 字体族/字号/字重与片段高亮已随 P1-1 闭环；快速样式、复制/粘贴样式、同层/子树批量更新、多选批量样式已随 P1-2 闭环；P1-3 已补齐关系线/外框/概要/标注的常用外观（颜色、填充、线宽、线型、箭头、文字样式）与属性弹窗，并把 XMind 互导降级改为按对象/原因/保留内容分组警告。渐变/半透明/纹理、更多形状、连线随填充色联动、关系线自定义曲线与箭头具体形状仍未完成。
3. **P0-1 已完成，P0-2 真机验收发现了下一批数据丢失与呈现缺陷。** `fad246f` 统一单/多 Sheet 导入返回结构，保留关系线、外框、浮动主题与主题设置，并修正关系线颜色从 `style.properties["line-color"]` 读取；`npm test` 16 个文件、232 个用例通过。P0-2 真机报告结论是**验收未全部通过**：NewMind → XMind 六项样式通过；XMind 27 → NewMind 因原生不透明颜色保存为 8 位 `#RRGGBBAA` 而全部丢失（**F1，P1 高**），另有警告只显示前三条（**F2**）和编辑 textarea 白底遮住主题样式（**F3**）。详见[真机互导验收报告](../../docs/qa/xmind-style-interop-2026-12-22.md)。
4. **P1-1 至 P1-6 全部完成，P1 主线实现收口；剩余是跨票真实 Obsidian 视觉/交互复验。** P1-3 已补齐关系线/外框/概要/标注的常用外观编辑、渲染与 XMind 互导，并把富文本备注策略落地为 `noteSpans` 往返或 Markdown/纯文本降级；P1-4 已把备注升级为 Obsidian 原生 Markdown 备注；P1-5 已把大纲升级为画布右侧停靠的持续编辑视图；P1-6 已把查找替换升级为大小写/全词/范围可选、按标记/标签/待办筛选，并支持真正隔离与返回全图。
5. **XMind 保真继续分层推进，先修真机验收阻断项再扩字段。** P0-2 已完成真机对开：导出方向六项样式真实渲染通过，导入方向非颜色字段可保留、颜色被 F1 阻断；F2/F3 也需修复。修复后应从 `dev` 新提交重建受测包并联合复验，再扩展字体/富文本、关系线/外框等常用样式以及清晰的结构化降级提示。报告基线是 `197691c`，不能当作 P0-1 版本的通过结论。
6. **Obsidian 差异化已大幅兑现。** 备注已随 P1-4 接入 Obsidian Markdown 渲染、双链与嵌入；大纲已随 P1-5 升级为右侧停靠的持续编辑视图并与画布同步；查找筛选已随 P1-6 支持大小写/全词/范围与标记/标签/待办筛选、真正隔离；后续媒体/链接选择器仍比复刻 Pitch 引擎或任务系统更值得先投入。
7. **非目标不因 XMind 升级到 27 而改变。** 联机协作、团队空间、SSO、Gallery、完整 AI 套件、完整 Gantt/Zone/Pitch 不列入追平 KPI；NewMind 的护城河是本地优先、可携带的 Markdown 数据与 Obsidian 库内知识流。

## 1. 基线、证据与验证边界

### 1.1 NewMind 当前基线

| 项 | 当前事实 | 证据 |
| --- | --- | --- |
| 分支 / 提交 | `dev`，`4b9c3a8`；已推送并与 `origin/dev` 同步；代码修复为 `fad246f`（P0-1），随后合并 P0-2 报告与本差距文档 | Git 状态与提交记录 |
| 版本 | 插件 `2.0.0`，`isDesktopOnly: true`，运行依赖仅 `fflate` | [`manifest.json`](../../manifest.json)、[`package.json`](../../package.json) |
| 文件与数据版本 | `.newmind.md` 为带 frontmatter 与 JSON 代码块的 Markdown 包裹格式，数据版本 `2`，兼容读取 v1 并迁移 | [`src/model/file-format.ts`](../../src/model/file-format.ts)、[`src/model/document.ts`](../../src/model/document.ts) |
| 自动化验证 | `npm test`：21 个测试文件、335 个用例通过；`npm run build`、`npm run smoke` 通过 | P1-6 完成后验证；jsdom 的 canvas `getContext` 提示属环境噪声 |
| 真机互导验收 | 已在隔离 Obsidian 1.15.1 与 XMind 27.01.05089 中完成 P0-2；方向 2（NewMind → XMind）六项通过，方向 1（XMind → NewMind）受 F1 阻断，F2/F3 待修 | [真机互导验收报告](../../docs/qa/xmind-style-interop-2026-12-22.md)；基线为 `197691c`，合入 P0-1 后尚未联合复验 |

> 测试结果是对当前代码基线 `fad246f` 的自动化覆盖声明（`4b9c3a8` 仅合入文档，不改代码）；真机结果以独立报告为准，不能用单元测试全绿替代。旧盘点中“测试因 EPERM 没跑成”只属于 2026-12-21 初版的环境状态，已过时。

### 1.2 XMind 版本口径

| 项 | 事实 |
| --- | --- |
| XMind 26 最后正式版 | **26.05.01107**，官方 changelog 日期为 2026-09-09；26 系列核心功能（结构、关系线、外框、概要、样式、全局主题等）作为本报告的比较基线 |
| 本机当前安装版 | 只读核验为 **27.01.05089**（`buildNumber` 202611160719，官方 changelog 日期 2026-11-17）；27 新增的云/AI/细节修复不当作 NewMind 对 26 的硬缺口 |
| XMind 资料 | 官方用户指南、changelog 与历史盘点 [`xmind-26-feature-inventory.md`](xmind-26-feature-inventory.md)。历史盘点只作线索，不用于判断 NewMind 当前状态 |

### 1.3 差距等级

- **G0 已对齐**：主流程与关键分支可用，只剩平台交互差异。
- **G1 小差距**：已有完整路径，选项、快捷操作或细节少于 XMind。
- **G2 中等差距 / 深化空间**：核心路径已存在，但覆盖面、粒度或工作流不完整。
- **G3 大差距**：缺关键能力，或只有数据模型/入口而未端到端闭环。
- **G4 范围外 / 不做**：依赖云与团队战略，或偏离本地 Obsidian 插件定位。

## 2. 本轮已补上的差距（不要再按旧版立项）

| 领域 | `fad246f` 已落地内容 | 仍不等价于 |
| --- | --- | --- |
| 六项主题样式 | `fill`、`textColor`、`borderColor`、`borderWidth`、`shape`（`rounded` / `rect` / `ellipse`）、`align` 的单主题显式覆盖；解析进入布局与渲染 | XMind 的完整主题外观库、渐变/半透明/纹理与 31 类形状 |
| 样式编辑面板 | 既有主题属性浮层内新增「主题样式」区；颜色、宽度、形状、恢复默认、清除整份；“对齐”仍从格式栏写显式覆盖 | 现成批量编辑、Quick Style、Copy/Paste/Update Style |
| 渲染与出口一致 | 静态画布、选中态、原地编辑、拖拽跟手卡与落点残影、SVG/PNG/打印复用同一外观来源；椭圆有真实几何与命中 | Outliner、Pitch 等非画布出口的同步改版 |
| 样式数据规则 | 单主题显式覆盖、不级联、不改连接线；字段级恢复默认只删自身；每次设置/恢复/清除为一条可撤销操作；无支持字段时不留空 `style` | 富文本片段级全部排版属性、连线颜色联动 |
| XMind 样式互导 | 六项显式值往返；`inherited`/缺失/不支持值不冒充覆盖；不支持值降级并给出可读警告；导出不把最终外观烘焙到每个主题 | 完整 XMind 样式保真；关系线/外框等完整外观 |
| 拖拽回归 | 主题组移动后概要范围重算一致，拖拽提交失败也清理落点预览/残影；已有结构编辑回归 | 不代表其他未覆盖的 XMind 导入导出路径已修复 |
| XMind 单 Sheet 导入修复（P0-1） | `fad246f` 统一单/多 Sheet 返回 `sheets` 结构，保留关系线、外框、浮动主题与主题设置；关系线颜色从 `style.properties["line-color"]` 读取；补单 Sheet 往返、持久化校验与颜色降级回归 | 不修复 P0-2 发现的 F1 颜色 8 位解析、F2 警告截断、F3 编辑白底；不代表全部 XMind 保真已对齐 |
| 常用对象保真（P1-3） | 关系线/外框/概要与标注共用颜色、线宽、线型、文字样式约定（`src/model/object-style.ts`），支持 solid/dashed/dotted/dash-dot、关系线箭头显隐与文字字体、外框/概要填充；ChartStore 新增对象更新命令并保持一次撤销；画布/场景/命中与属性弹窗消费同一份样式，标注复用主题样式与 `attributedTitle`；XMind 互导补齐对象样式、概要/外框闭开区间、`noteSpans`/`realHTML` 与 Markdown 降级，并按对象/原因/保留内容输出完整警告 | 自定义关系线控制点仍不写入 .xmind；箭头只映射存在与否（导出为方形）；渐变/半透明/纹理、更多形状仍未做；真机视觉复验待做 |

相关代码入口：[`src/model/topic-style.ts`](../../src/model/topic-style.ts)、[`src/model/object-style.ts`](../../src/model/object-style.ts)、[`src/model/xmind-notes.ts`](../../src/model/xmind-notes.ts)、[`src/layout/layout-chart.ts:346`](../../src/layout/layout-chart.ts#L346)、[`src/render/scene.ts`](../../src/render/scene.ts)、[`src/render/svg-painter.ts`](../../src/render/svg-painter.ts)、[`src/view/aux-object-modal.ts`](../../src/view/aux-object-modal.ts)、[`src/view/newmind-view.ts`](../../src/view/newmind-view.ts)、[`src/model/xmind.ts`](../../src/model/xmind.ts)。

## 3. 当前能力矩阵

| 能力域 | XMind 本地桌面版状态 | NewMind `fad246f` 现状 | 差距 | 后续优先级 |
| --- | --- | --- | --- | --- |
| 核心主题编辑：增删改、折叠、多选、拖拽、撤销、缩放/平移/适应 | 成熟完整 | **已实现核心闭环**，拖拽预览/落点/结构维护有集成测试 | **G0** | 只做回归保护 |
| 多 Sheet 管理 | 新建、切换、重命名、复制、移动等 | 新建/删除/重命名/切换/活动 Sheet 持久化/多 Sheet XMind 互导已有；管理动作较少 | **G0–G1** | P2，按需求补复制/排序 |
| 结构 | 多种结构、方向、分支级混用 | 四种主要结构 + 紧凑布局；无分支级混用 | **G2** | P2，按用户调研补 1–2 种高频结构 |
| 主题文字与富文本 | 字体、字号、字重、颜色、粗斜下划线删除线、高亮、对齐、大小写、片段级富文本 | P1-1 已闭环：主题与片段字体/字号/字重/颜色/高亮进入布局测量、场景与 SVG/PNG、属性面板与格式栏、撤销、v2 持久化与 XMind 互导；片段粗斜下划线已有；整主题斜体/文字装饰、大小写转换仍未做 | **G1–G2（P1-1 已落地）** | P1-2 |
| 主题外观样式 | 30+ 形状、填充、边框、文字、快速样式、复制/粘贴/更新样式 | 六项显式覆盖 + 主题级字体/字号/字重 + P1-2 样式工作流（快速样式、复制/粘贴样式、更新到同层/子树、多选批量）已落地；渐变/纹理/半透明、更多形状仍缺失；P0 最终联合复验已通过 | **G2** | P2-2 |
| 全局主题、背景、自定义配色 | 骨架、配色、背景、全局字体、分支线宽/渐变、自定义主题库 | 五套内置骨架、三种全局字体、中心字号、分支线宽可调；`background`/`branchPalette`/`lineTaper` 等模型未全部开放为可编辑并生效，自定义主题未做 | **G2** | P2-2 |
| 关系线/外框/概要/标注/浮动主题 | 均为可调形状、填充、线型、文字的对象 | P1-3 已落地：关系线/外框/概要/标注可点击选中，通过 `Enter`/双击/右键弹窗编辑文字、颜色、填充、线宽、线型、箭头与字体；场景、SVG/PNG/打印共用样式；XMind 互导按对象补齐常用字段与完整降级警告，浮动主题仍仅基础位置/文字/主题样式 | **G1–G2（常用外观已落地）** | P2-2（更多形状/全局主题）；关系线自定义曲线与箭头具体形状按需补 |
| 标记/标签/待办/编号 | 多组图标、自定义标记、标签排序高亮、待办进度、Task、分级编号 | 基础标记按钮、逗号标签、单主题待办、四种编号可用；分级编号起始值等模型未开放 UI | **G1–G2** | P2-4，轻量增强 |
| 备注 | 富文本、列表、图片等 | P1-3 已落地 XMind 备注策略（`noteSpans` 往返为 `plain + realHTML`，富文本结构转 Markdown，图片/嵌入内容与不支持行内样式按原因降级）；P1-4 已把 `note` 作为 Markdown 真源：弹窗左编辑右用 Obsidian `MarkdownRenderer` 实时预览，备注总览渲染预览，双链/嵌入可点并跳转，旧 `noteSpans` 折叠为行内 HTML；尚未做真实 Obsidian 视觉验收 | **G1–G2（已落地）** | 真实 Obsidian 视觉验收随 P1 联合验收补做 |
| 图片/附件/音频/公式 | 本地选图、缩放；附件/音频为独立对象；LaTeX 公式渲染与编辑 | 模型与入口已有，但主要靠手输路径/公式文本；缺选择器、拖放、缩放手柄、录音、公式预览 | **G2–G3** | P2-1 先做图片/附件选择与缩放；录音/公式排版放 P3 |
| 超链接 | 网页、主题、本地文件/文件夹等 | 主题超链接仍为单字符串输入/打开；备注内 `[[双链]]`/`![[嵌入]]` 已接入 Obsidian 渲染与打开 | **G2** | P2-1 联动 |
| 查找替换/主题筛选 | 大小写/全词/范围替换、按标记标签待办过滤 | P1-6 已落地：查找栏支持大小写、全词、全部/仅主题/仅备注范围与上/下匹配；替换全部沿用同一组选项并限定在当前匹配/筛选主题；可按标记（含任一标记）、标签（逗号 AND，带标签补全）与待办（已完成/未完成/有待办/无待办）筛选；勾选「仅显示匹配」时只把命中及祖先交给布局，真正隐藏其余主题；横幅与「显示全部」/Escape/关闭提供返回全图出口；尚未做真实 Obsidian 视觉验收 | **G1–G2（已落地）** | 真实 Obsidian 视觉验收随 P1 联合验收补做；P2-4 可复用同一筛选底座做标签轻量增强 |
| Outliner 大纲 | 专门高效编辑视图，支持增删改、折叠、移动、搜索 | P1-5 已落地：画布右侧停靠的持续编辑面板；输入改字、Enter/Ctrl+Enter 新增、空行 Backspace/Delete 或工具栏删除、Tab/Shift+Tab 缩进/反缩进、Alt+↑/↓ 与拖动手柄排序（前/后/子主题落位）、折叠与画布共用 `collapsed`；查找过滤并以 Enter/Shift+Enter 定位（自动展开祖先并滚到画布可见）；与画布实时同步且开合状态随视图 state 恢复；尚无真正 Obsidian 视觉验收 | **G2（已落地）** | 真实 Obsidian 视觉验收随 P1 联合验收补做 |
| Pitch / Zen | 完整演示编排；Zen 专注 | Pitch 为文字卡片翻页；Zen 为隐藏干扰的轻量模式 | **G3 / G2** | P3；保留轻量 Zen，不重造完整 Pitch |
| XMind `.xmind` 互导 | 原生完整格式 | 多 Sheet、主题/备注/标签/标记/图片等基本往返；P0-1/P0-3 修复单 Sheet 丢字段、关系线颜色与 8 位不透明颜色；P0-4/P0-5 修复完整警告与编辑态；P1-3 补关系线/外框/概要/标注常用外观、闭开区间、备注 `noteSpans`/Markdown 策略与按对象/原因/保留内容分组警告；P1-4 的原生 Markdown 备注沿用该互导策略（纯 Markdown 导出按原文写 `plain` 并提示）；附件/音频/公式、自定义关系线曲线与箭头具体形状仍降级 | **G2（常用字段已对齐；真机复验未做）** | 真机视觉复验随 P1 联合验收补做 |
| 通用导入导出/打印 | PDF/JPEG/SVG/PNG/Office/OPML 等与导出选项 | `.xmind`、Markdown/OPML 大纲、SVG/PNG/打印已有；无 PDF、高倍率/透明背景/当前分支等选项 | **G2** | P2-3 |
| 任务/Gantt/Zone/高级布局/模板库/智能参考线 | 完整项目管理与内容生态 | 无对应完整系统，只有轻量待办与基础布局 | **G3–G4** | P3 或不做 |
| 快捷键偏好 | 可按分类搜索并重绑快捷键 | 固定平台映射；依赖 Obsidian 命令级快捷键，画布内键不全部可配 | **G1–G2** | P3 |
| 协作/评论/团队空间/SSO/Gallery/云同步 | XMind 云与团队能力 | 无，非插件职责 | **G4** | 不做；交给 Obsidian 同步或共享库 |
| AI | XMind 26/27 的 AI 助手能力 | 无内置 AI，也不应作为核心编辑前提 | **G4（产品边界）** | 不做完整复刻；未来至多做可选、本地/用户自配模型增强 |

## 4. 后续改造优先级

排序原则：**先消除数据正确性风险，再验证已交付闭环，再做高复用/高频的样式深度，随后做 Obsidian 差异化，最后按真实需求补中低频能力。** 工作量 S/M/L 为相对量级，不是工期承诺。

### P0：立即做，先保数据与信任

| 排名 | 改造项 | 状态、事实与下一步 | 工作量 / 依赖 |
| --- | --- | --- | --- |
| **P0-1（已完成）** | **修 XMind 单 Sheet 导入丢字段与关系线颜色解析** | `fad246f` 已合入 `dev`：单/多 Sheet 均返回 `sheets`，保留关系线、外框、浮动主题与主题设置；关系线颜色从 `style.properties["line-color"]` 读取，缺省/非法值不写空样式。已补单 Sheet 往返、导出后重导入、非法颜色降级等测试；全量 232 用例通过 | 已完成；保留测试防回归，后续改动 XMind 导出/导入继续跑全量 |
| **P0-2（验收已完成，结论未通过）** | **六项样式互导的真机对开验收** | 已在隔离 Obsidian 1.15.1 + XMind 27.01.05089 实测并归档，报告已纳入 `docs/qa/`。N→X 六项显式/默认/部分覆盖/未设置与 SVG/PNG 一致均通过；X→N 非颜色字段可保留，但 F1 使原生 8 位颜色全部丢失，F2 静默截断第 4 条以后警告，F3 编辑白底遮住样式。详见[报告](../../docs/qa/xmind-style-interop-2026-12-22.md) | 验收已完成；报告基于 `197691c`，须在修完下列缺陷后从新 `dev` 重建并联合复验 |
| **P0-3（立即修复，F1）** | **接受 XMind 27 原生不透明 `#RRGGBBAA` 颜色** | 原生 XMind 27 保存完全不透明颜色时写 8 位十六进制（如 `#FFD966FF`）；当前配色校验只接受 6 位，导致 X→N 填充/文字/边框色均被拒并误报非纯色。将 `AA=FF` 解析为显式六位颜色并正常参与样式/降级；只有真实 alpha<FF 或非法值才忽略并给可读警告；核对导出仍写 XMind 可读格式 | S；依赖原生夹具；修复后对原生夹具重新验证六项与半透明变体 |
| **P0-4（立即修复，F2）** | **不再只显示前三条导入/导出警告** | `importXMindFile` / 导出路径的 `slice(0, 3)` 会隐藏形状降级等后续警告。改为按主题/问题归并的完整可访问提示（例如可展开详情或持久通知），保持单条汇总避免刷屏，并测超过三类警告 | S；依赖 P0-3 后全新原生夹具 |
| **P0-5（立即修复，F3）** | **编辑态保持主题外观可见** | 进入原地编辑时 `.newmind-node-editor` 计算背景为不透明白色，遮住主题填充/圆角/边框。调整 CSS/视图变量让编辑控件透明或匹配主题，并保留文字色与可读性；用真实 Obsidian 编辑/提交、SVG/PNG 回归确认仅编辑态变化 | S–M；与 F1/F2 可并行；避免影响选中 halo 与导出 |

### P1：下一批主线，按以下顺序推进

| 排名 | 改造项 | 为什么现在做 / 可交付的切片 | 工作量 / 依赖 |
| --- | --- | --- | --- |
| **P1-1（已完成）** | **字体、字号、字重与富文本统一闭环** | 已实现（2026-12-25）：`src/model/typography.ts` 统一解析规则（显式 > 层级/主题默认、6–240 px、100–900 整百字重与名称、非法值回退）；布局逐段测量宽度/行高并同步椭圆缩放；场景逐段输出字体并绘制 `highlight` 底框（SVG/PNG/打印共用）；属性面板新增主题字体/字号/字重与逐项恢复，格式栏新增高亮 5 色与清除、片段字体/字号；`.xmind` 支持 `fo:font-family`/`fo:font-size`(pt↔px)/`fo:font-weight` 与 `attributedTitle`（粗斜下划线删除线/颜色/高亮/字号/字体/字重/段落对齐）。`npm test` 280 项通过、build/smoke 通过；仅自动验证，未做真机视觉复验 | 自动测试与构建完成；真机视觉复验随 P1 联合验收补做 |
| **P1-2（已完成）** | **样式工作流：Quick Style、复制/粘贴样式、更新到同层/子树、多选批量** | 已实现（2026-12-25）：`src/model/style-workflow.ts` 定义 6 套快速样式预设、显式样式快照与同层/子树范围规则；ChartStore 新增 `patch-styles`、`quick-style`、`paste-style`、`update-style` 命令，整批单步撤销且不级联；属性面板支持单主选或全部选中主题批量改样式并显示已覆盖/默认/混合状态，新增快速样式画廊、复制/粘贴样式、更新到同层/子树入口（面板、右键菜单、命令面板）；`npm test` 291 项通过、build/smoke 通过，仅自动验证 | 自动测试与构建完成；真机视觉复验随 P1 联合验收补做 |
| **P1-3（已完成）** | **XMind 常用对象保真第二阶段** | 已实现（2026-12-26）：新增 `src/model/object-style.ts` 共享对象样式字段/默认/线型解析与补丁合并；关系线/外框/概要/标注可点击选中并经 `Enter`/双击/右键弹窗编辑文字、颜色、填充、线宽、线型、箭头与字体，属性保存单步撤销；场景/画布/SVG/打印共用样式，标注渲染主题样式与 `attributedTitle`；XMind 互导补齐 `line-color/line-width/line-pattern`、`svg:fill`、`fo:color/fo:font-*`、箭头显隐、概要/外框闭开区间与 `noteSpans`/Markdown 策略；新增按对象/原因/保留内容分组警告与 `ObjectIssueCollector`/`xmind-notes.ts`；`npm test` 304 项、build/smoke 通过；仅自动验证，未做真机视觉复验 | 自动测试与构建完成；真机视觉复验随 P1 联合验收补做；自定义曲线/箭头具体形状与 P1-4 备注编辑留后续 |
| **P1-4（已完成）** | **把备注变成 Obsidian 原生 Markdown 备注** | 已实现（2026-12-26）：`note` 作为 Markdown 真源；新增 `src/model/note-markdown.ts`（`noteSpans` 折叠为行内 HTML Markdown，HTML/实体转义与样式校验）与 `src/view/markdown-note.ts`（`MarkdownRenderer.render` + `workspace.openLinkText` + `Keymap.isModEvent`）；备注弹窗改为左编辑/右实时预览（150ms 防抖、串行/最新优先、每轮新 Component 并卸载上一轮）；备注总览逐条渲染 Markdown，标题/非链接区域跳回主题，内部链接打开不关总览；旧的 `noteSpans` 备注打开即显示行内 HTML 源、保存后落成 Markdown；XMind 互导保持 P1-3 策略（行内 `noteSpans` 往返、结构转 Markdown、不支持内容按对象/原因提示、纯 Markdown 按原文写 `plain` 并提示）；`npm test` 313 项、build/smoke（285.6kb）通过；仅 jsdom 自动验证，未做真实 Obsidian 视觉验收 | 自动测试与构建完成；真实 Obsidian 视觉验收随 P1 联合验收补做 |
| **P1-5（已完成）** | **Outliner 从弹窗升级为可持久编辑的大纲视图** | 已实现（2026-12-26）：删除模态输入列表，改为画布右侧停靠的 `OutlinePanel`（`src/view/outline-panel.ts`），画布外层新增 `.newmind-main` 弹性布局；`src/model/outliner.ts` 扩展 `outlineRows` 尊重画布折叠（可传 `respectCollapsed:false` 取全树）、`searchOutlineRows`（命中+祖先）、`outlineDropTarget`（前/后/子主题落位与非法落点拦截）、`moveOutlineTopic`（Alt+↑/↓ 同级排序）；面板复用 `indentTopic/outdentTopic` 与同源 `ChartStore` 命令（同一撤销栈/保存链），支持改字、新增同级/子主题、删除子树、折叠、缩进/反缩进、拖拽排序、查找过滤与 Enter 循环定位；画布选择/文字/结构/折叠变化实时同步，开合状态进入视图 `getState/setState`；顺手修正 `move-node` 同父下移/追加的插入点偏移（与 `move-nodes` 语义对齐）；`npm test` 324 项、build/smoke 通过；仅 jsdom 自动验证，未做真实 Obsidian 视觉验收 | 自动测试与构建完成；真实 Obsidian 视觉/鼠标拖拽验收随 P1 联合验收补做 |
| **P1-6（已完成）** | **查找替换与主题筛选 2.0** | 已实现（2026-12-26）：新增 `src/model/search-filter.ts` 可复用筛选底座（`collectTopics`、大小写/全词/范围匹配、标记/标签/待办筛选、命中+祖先闭包、`isolateDocument` 布局裁剪、`replaceInText` 字面替换）；查找栏新增 `Aa`、`全词`、范围、标记/标签/待办控件，替换全部沿用选项并限定当前匹配/筛选主题；`replace-text` 命令兼容扩展 `caseSensitive/wholeWord/scope/ids`；`仅显示匹配` 从淡显升级为真正隐藏（布局文档裁剪，命中+祖先+根可见），`显示全部`/Escape/关闭清空条件返回全图；顺手修复 `todo:false` 在严格读取时被丢弃导致未勾选待办无法持久化/筛选的问题；`npm test` 335 项、build/smoke（310.4kb）通过；仅 jsdom 自动验证，未做真实 Obsidian 视觉验收 | 自动测试与构建完成；真实 Obsidian 视觉/交互验收随 P1 联合验收补做 |

### P2：后续按真实需求做，先做低成本高感知项

| 排名 | 改造项 | 说明 | 工作量 |
| --- | --- | --- | --- |
| **P2-1** | 本地媒体与链接体验 | 图片/附件文件选择器与拖入、图片缩放/重置/替换、路径校验；把 Obsidian `[[笔记]]`/块引用接进超链接，XMind 外部链接保留兼容字符串。音频录音、LaTeX 公式可视化排版器放 P3 或按需 | S–M |
| **P2-2** | 全局外观小闭环 | 开放并真正消费背景色、自定义调色板、全局字体列表、分支线宽/渐变线宽等；允许保存/导入自定义主题文件，但不做贴纸/Gallery/主题市场 | M |
| **P2-3** | 导出选项与打印友好 | 优先 PDF、高倍率 PNG、当前分支/选中范围、透明或指定背景、打印分页；复用场景渲染主干。Office 输出不做 | S–M |
| **P2-4** | 标签、待办、编号与标记的轻量增强 | 标签筛选/排序/高亮、子待办完成度、编号分层与 `startAt` 开放 UI；完整 Task/Gantt/Zone 仍不做 | S |
| **P2-5** | 结构按需扩展 | 在用户调研后补 1–2 种高频结构或有限分支级方向，不追求 XMind 结构数量对齐；需单独评估布局成本 | M–L |
| **P2-6** | 快捷键偏好与可发现性 | 提供只读或可自定义快捷键表、补齐缺失命令的 Obsidian 快捷键注册；插件内键位重绑可延后 | S |

### P3 / 明确不做

| 方向 | 判断 |
| --- | --- |
| 完整 Pitch 演示引擎 | 保留轻量按主题走查/Zen；完整分页编排、转场、演讲者工具与 Markdown 幻灯片生态重叠，投入产出低 |
| 完整任务管理、Gantt、Zone | 项目排期方法论，非知识管理主线；只保留轻量待办增强 |
| 音频录音、完整 LaTeX 公式编辑器 | 有真实需求再评估；优先保证已有公式文本/媒体路径正确显示和往返降级 |
| Office 三件套、TextBundle、OCR 等低频格式 | 不纳入主线；依托 Obsidian 生态或后续按需 |
| 大量形状、贴纸插画库、模板/主题市场 | 先有样式深度和用户量再考虑内容生态；避免按 XMind 功能数量堆砌 |
| 实时协作、评论、团队/SSO、云盘分享、Gallery | G4；由 Obsidian Sync/Publish 等生态承担，NewMind 保持本地优先与离线可携带 |
| 完整复刻 XMind AI 助手 | G4；不与本地编辑核心捆绑；未来如做仅做可选、可关闭、用户自配模型的增强 |

### 依赖关系速览

```text
P0-1 单 Sheet/关系线修复（fad246f）──► 已修复，防回归
P0-2/P0 最终联合复验（2026-12-24 通过）──► P1-1 字体/富文本闭环（已完成）──► P1-2 样式工作流（已完成）
                                                                          └─► P1-3 XMind 保真第二阶段（已完成）
P1-3 备注降级策略（已完成）──► P1-4 Obsidian 原生 Markdown 备注（已完成）
P1-5 Outliner 持续编辑视图（已完成）──► P1-6 查找筛选 2.0（已完成）
P1-1…P1-6 自动验收完成 ──► 跨票真实 Obsidian 视觉/交互复验（未建票）
```

## 5. NewMind 的差异化机会（Obsidian 插件定位）

1. **导图与 Obsidian 知识网络连通**：把备注/主题接到 `[[双链]]`、嵌入笔记、块引用、库级搜索与标签筛选，这是独立桌面 XMind 难以替代的本地知识管理价值。
2. **本地优先、可携带、可审计**：当前 `.newmind.md` 是 Markdown 包裹 JSON，兼容 v1→v2 安全迁移；继续做透明可迁移的数据语义、导入导出保真与 Git 友好性，比增加 Office 导出更长期。
3. **导图—大纲—备注闭环**：已有 Outliner 底层、备注总览、Markdown/OPML 转换；优先将它们做成可持续录入与整理的原生视图，而不是复刻完整 Pitch。
4. **轻量但一致的视觉样式**：在六项闭环上补字体与样式工作流，再考虑与 Obsidian 主题适配的少量高质量自定义主题；不做形状/贴纸竞赛。

## 6. 待验证与限制

1. `fad246f` 的 16 files / 232 tests、build、smoke 自动化通过；但真机 P0-2 仍发现 F1–F3，说明单测全绿不等于真机验收通过。视觉/交互验收以隔离真实应用取证为准。
2. P0-2 六项真机对开已完成：N→X 通过，X→N 受 F1 阻断；报告基线为 `197691c`，没有验证 P0-1 合入后的新包，也仅实测 XMind 27.01.05089（未测 26）。F1–F3 修复后必须重建、重新记录哈希并联合复验，不能沿用旧报告结论。
3. P0-1 的单 Sheet 导入丢字段与关系线颜色读取缺陷已由 `fad246f` 修复并由回归测试覆盖；后续 XMind 改动仍须运行这些用例，但 F1–F3 是另外三个未关闭缺陷。
4. XMind 27.01.05089 为当前安装版；26 系列以官方 changelog/指南和历史盘点为基线。未逐一安装旧版核对每个界面，不把 27 新增云/AI功能作为 26 追平项。
5. 本次未做 10k 主题性能、移动端（桌面专属）、大图打印内存、付费套餐门槛实测；这些不影响优先级主结论。
6. P1-3 仅通过自动测试、构建与冒烟；关系线/外框/概要/标注样式、属性弹窗与 XMind 备注策略尚未在真实 Obsidian + XMind 中做视觉/真机复验，不能把单测通过当成真机通过。
7. P1-4 仅通过 jsdom 自动测试、构建与冒烟；`MarkdownRenderer` 在单测中使用最小替身，真实 Obsidian 中 `[[双链]]`、`![[嵌入]]`、内部链接点击与实时预览的最终外观尚未做真机视觉验收。
8. P1-5 仅通过 jsdom 自动测试、构建与冒烟；拖拽使用模拟的 PointerEvent + 行矩形，尚未在真实 Obsidian 1.15 中验证停靠面板外观、鼠标拖拽、焦点与滚动定位。
9. P1-6 仅通过 jsdom 自动测试、构建与冒烟；隔离使用裁剪后的布局文档，未在真实 Obsidian 1.15 中验证筛选态下的视觉、撤销/保存交互、真实 IME 输入与大图筛选性能。

## 7. 主要依据

- 本项目：[`src/model/topic-style.ts`](../../src/model/topic-style.ts)、[`src/model/document.ts:16`](../../src/model/document.ts#L16)、[`src/model/document.ts:531`](../../src/model/document.ts#L531)、[`src/model/xmind.ts`](../../src/model/xmind.ts)、[`src/layout/layout-chart.ts`](../../src/layout/layout-chart.ts)、[`src/render/scene.ts`](../../src/render/scene.ts)、[`src/render/svg-painter.ts`](../../src/render/svg-painter.ts)、[`src/view/newmind-view.ts`](../../src/view/newmind-view.ts)、[`src/view/outline-panel.ts`](../../src/view/outline-panel.ts)、[`src/model/rich-text.ts`](../../src/model/rich-text.ts)、[`src/model/outliner.ts`](../../src/model/outliner.ts)、[`src/model/search-filter.ts`](../../src/model/search-filter.ts)、[`src/model/themes.ts`](../../src/model/themes.ts)。
- 决策与规格：[`docs/adr/0001-topic-style-explicit-overrides.md`](../adr/0001-topic-style-explicit-overrides.md)、[`docs/topic-style-mvp-spec.md`](../topic-style-mvp-spec.md)、[`README.md`](../../README.md)、[`GLOSSARY.md`](../../GLOSSARY.md)。
- P0-2 真机验收取证：[`docs/qa/xmind-style-interop-2026-12-22.md`](../../docs/qa/xmind-style-interop-2026-12-22.md)（基线 `197691c`；证据索引与覆盖限制以报告为准）。
- XMind 官方入口：[Changelog](https://xmind.com/changelog)、[用户指南](https://xmind.com/user-guide)、[Style](https://xmind.com/user-guide/style-new)、[Quick Style](https://xmind.com/user-guide/quick-style-new)、[Text & Formatting](https://xmind.com/user-guide/text-new)、[Outliner](https://xmind.com/user-guide/outliner-new)、[Notes](https://xmind.com/user-guide/note-new)、[Export](https://xmind.com/user-guide/export-new)。
- 历史资料：[`docs/research/xmind-26-feature-inventory.md`](xmind-26-feature-inventory.md)（旧盘点仅作历史线索，不用于覆盖当前实现事实）。
