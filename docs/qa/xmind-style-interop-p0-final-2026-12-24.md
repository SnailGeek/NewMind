# P0 联合真机复验报告：XMind 互导颜色、完整警告与编辑态外观

- 验收日期：2026-12-24
- 受测提交：`dev` / `feat/p0-xmind-interop` `43022189db2479534eaa4c588385d041fd784ba1`
- 结论：**在 Obsidian 1.15.1 + XMind 27 范围内通过**。P0-3（F1）、P0-4（F2）、P0-5（F3）均达到联合复验要求，P0-1/P0-2 基线未发现由本组改动引入的回归。限制与未验项见下文；P0 规格仍等待用户在规格详情中点击「Complete」完成最终收口。
- 自动基线：`npm test` 16 个测试文件、259 项通过；`npm run build` 通过；`npm run smoke` 通过。

## 1. 受测包与隔离环境

| 项目 | 记录 |
| --- | --- |
| Git | `dev` 与 integration 均指向 `43022189db2479534eaa4c588385d041fd784ba1`（含 3 张实现票、code-review 修复及真机测试中发现的焦点守护修复） |
| Obsidian | 1.15.1（Windows，全新隔离 profile `tmp/qa-p0-final-20261224-v2/obsidian-profile`；新 vault `tmp/qa-p0-final-20261224-v2/vault`） |
| XMind | 27.1.5089.202611160719 / UI 27.01.05089（全新隔离 profile `tmp/qa-p0-final-20261224-v2/xmind-profile`；未登录账号，本地离线打开） |
| 受测包 main.js | 213505 bytes，SHA256 `FFE74EF004D3E024791E71A18FD91F603DC66149F53F65957346B08AA9BAA0D7` |
| 受测包 styles.css | SHA256 `665F44AC7B2FAA7FD0C18329F15955F57C78336DB889A0592921E2F9B9C63E4B` |
| 受测包 manifest.json | SHA256 `666D55232CF7FFA173BBA5D305E6FE1775E0EAD4DD02E683B03403AA9A49C8F4` |
| 构建来源 | 从上述提交执行 `npm run build` 后安装；构建产物副本在 `tmp/qa-p0-final-20261224-v2/reference/package/` |

隔离 vault 新建并使用新的 Obsidian profile；XMind 使用新建 profile。原生 `.xmind` 夹具从旧基线证据复制为新 fixture 副本，没有复用旧 vault 中已导入的 Markdown、旧 profile 缓存或旧报告结论。旧 P0-2 报告与证据未被修改。

## 2. F1：原生存量八位颜色与导入持久化

**结论：通过。**

- 直接导入 XMind 27 原生保存的 `qa-p0-final-native.xmind`：受保护历史中三条不透明颜色全部恢复。`XMind六项显式` 持久化为 `fill #FFD966`、`textColor #7F0000`、`borderColor #1565C0`、`borderWidth 8`、`shape rect`、`align right`；`仅填充` 有显式 `fill #E8F5E9`；`文字色+边框色` 保留两色及宽度/圆角；根主题仍无显式 style。
- 原生不透明八位颜色不再报“不是不透明纯色”。同一夹具的对话框只有 1 条“暂不支持的形状”警告；三色错误警告消失。`circle.compact` 仍降级、不映射成椭圆。
- `qa-p0-final-native-alpha.xmind` 的半透明填充变体：不透明三色仍正常恢复；仅 `仅填充` 的半透明填充被忽略，警告共 2 条（半透明填充 + 不支持形状）；其他显式字段保留。
- 合成夹具 `qa-p0-final-many-warning.xmind`（10 条分组警告）逐字段验证：
  - 渐变覆盖合法不透明八位填充时只降级填充、保留文字/边框/宽度/形状/对齐；
  - 真正半透明 `#E8F5E980` 填充只忽略填充，其余 5 项保留；
  - 不支持形状只忽略形状，其余颜色/宽度/对齐保留；
  - 过期字体、渐变边框、非法对齐、超界宽度、非法文字色、非法边框色、非法线型各自只降级对应字段；
  - 导入后落盘 Markdown 中所有颜色均为六位大写，没有八位值。
- 持久化校验与保存文件核对见 `evidence/import-style-audit.json`（26 项通过）及 vault 中对应导入后的 Markdown。

## 3. F2：完整警告、可访问结果对话框与焦点

**结论：通过。**

- 原生夹具导入打开「导入样式兼容性提示」：摘要「已导入 1 张画布，共 1 条警告。」，正文显示完整形状警告，无颜色误报；点击「知道了」关闭后焦点回到新打开画布。
- 原生半透明夹具对话框完整显示 2 条警告，操作成功、文件已落盘并打开；不会因警告取消或回滚。
- 多降级导入夹具：7 条警告完整显示（第 4、5、6、7 条均可见）；扩展的 10 条警告夹具：对话框含 10 条 `li`，摘要「已导入 1 张画布，共 10 条警告。」，按生产者顺序完整，无截断。
- 对话框在真实 Obsidian 中的可访问性树显示：`dialog` 名称为「导入样式兼容性提示」，描述为摘要；内部有 `region`、10 个 `listitem`、按钮「知道了」。见 `evidence/obs-f2-many-warning-ax.json`。
- 打开后焦点位于对话框容器；Tab 进入警告列表 `region`，再 Tab 到「知道了」；Escape 与按钮均可关闭，关闭后焦点回到当前 `newmind-canvas-wrap`。
- 10 条警告时，列表 `clientHeight=358`、`scrollHeight=460`、`overflow-y:auto`；滚动到列表底部 `scrollTop=102`，外层对话框 `scrollTop=0`，标题、摘要、关闭按钮仍在窗口内；其余警告全文可见。见截图 `evidence/obs-f2-many-warning-dialog-scrolled.png` 与 `evidence/obs-interop-many-warning.json`。
- 零警告 `qa-p0-final-clean.xmind` 导入：不打开对话框，只保留普通成功 Notice「已导入 1 张画布」。
- 导出警告：`qa-p0-final-export-warning.md` 经真实导出入口写出 `qa-p0-final-export-warning.xmind` 后打开「导出样式兼容性提示」，摘要包含目标文件名与完整 1 条警告，点击关闭后焦点回画布；文件已写入。
- 无警告的 `qa-p0-final-export-properties.md` 导出只显示普通成功 Notice，不打开对话框。
- **真机验收中额外发现并修复的缺陷**：导入打开新文件后，宿主异步把焦点从对话框重置到 `BODY`，导致对话框没有自动把键盘注意力带到结果。已在集成提交前加入短暂的焦点守护（仅当焦点落到对话框外时补回，关闭即停止）并补 jsdom 回归；最终受测包复验确认导入警告打开时 `activeElement` 为对话框，Tab/Shift+Tab、Escape、关闭按钮和焦点恢复均正常。

## 4. F3：透明主题原地编辑框

**结论：通过。**

在隔离 Obsidian 1.15.1 默认浅色主题、最大化窗口中，把画布缩放到 45% 后通过真实鼠标点击选中节点、按 Space 键盘进入编辑（45% 只是避免右侧属性面板遮住用于自动化的鼠标命中点，不改变透明规则或产物）。逐项核对：

| 编辑节点 | 底层画布形状/填充/边框仍存在 | 编辑框计算背景 | 文字/光标与对齐 | 覆盖 |
| --- | --- | --- | --- | --- |
| 全显式直角左对齐 | `rect #FFD966 / #1565C0 / 6` | `rgba(0,0,0,0)`，无背景图/边框/阴影 | `#7F0000`、左对齐、600、行高与内边距来自解析布局 | 有 |
| 显式圆角右对齐 | `rect #E8F5E9 / #2E7D32 / 4`，rx16 | 同上 | `#1B5E20`、右对齐、圆角匹配 | 有 |
| 显式椭圆居中 | `ellipse #006064 / #FB8C00 / 5` | 同上 | `#FFFFFF`、居中、圆角 `50%` | 有 |
| 未设置填充、继承默认 | `rect #233ED9 / #6D4C41 / 3` | 同上 | `#4E342E`、左对齐 | 有 |
| 空白新节点 | `rect #D1C4E9 / #6A1B9A / 4` | 同上，编辑框 `value=""` 时已可见 | 光标可见、居中 | 有 |

- 普通编辑态与聚焦态下，编辑框均无白底；`backgroundImage=none`、`borderTopWidth=0px`、`boxShadow=none`、`outlineStyle=none`、`backgroundColor=rgba(0,0,0,0)`。画布继续绘制真实填充、圆角/椭圆与彩色边框；目标节点的 SVG 文字在编辑期被隐藏，由 textarea 接管，避免双绘。
- 进入编辑不写样式；在实际输入 `【验收】` 并按 Enter 提交后，文本更新并最终落盘，六个显式样式字段原样保留；编辑框隐藏，画布恢复。编辑期间另有一次导出 SVG/PNG，状态仍处于编辑中且导出文件不含编辑器 UI。
- 静态导出：`qa-p0-final-ui-f3-final.svg` 仅含 6 个 `rect`（含背景）、1 个 `ellipse`、5 个 `text`，无 `textarea`/`foreignObject`/编辑类；保留显式填充与边框颜色；PNG 302808 bytes，3212×1652。见 `evidence/f3-export-audit.json`。
- 选中 halo、格式条、拖拽预览等原有交互未见异常；编辑态下静态导出不包含 editor 覆盖层。

## 5. P0-1 / P0-2 回归与 NewMind → XMind 27

**结论：通过（受测范围内）。**

- 单 Sheet 导入 `qa-p0-final-single-sheet.xmind`：落盘 Markdown 保留 1 张 Sheet、关系线文本「依赖」及颜色 `#3366CC`、外框「一组」及颜色 `#00AA55`、浮动主题「浮动主题」及位置 `(140,-60)`、主题背景 `#F4F1EA`、紧凑布局与结构；零警告。
- 从该导入文档再次导出并审计原始归档：Sheet 背景、结构/紧凑扩展、关系线颜色 `#3366CC`、外框颜色 `#00AA55` 保留（1 个关系、1 个外框）；导出后的 `content.json` 没有把主题默认外观烘焙到未覆盖主题。
- 说明：现有导出器不自带浮动主题回写，导出的 `content.json` 无 `detached`；浮动主题在导入与 Markdown 持久化链路保留，该导出限制在 P0-1 基线中已存在，本规格未改动，未算作本次回归。见 `evidence/archive-export-audit.json` 的 `singleSheetExportFloating=0`。
- 六种显式状态的 15 节点导出文档 `qa-p0-final-export-properties.xmind`：33 个导出颜色全部为六位大写；根显式六项完整；仅填充/仅文字色/仅边框色/仅边框宽/成对字段/仅形状（含显式默认圆角）/仅对齐（含显式默认居中）/六项全设/未设置均与预期属性逐项相符；未设置节点无 `style`。见 `evidence/archive-export-audit.json`（37 项通过）。
- 在真实 XMind 27 中打开 `qa-p0-final-export-properties.xmind`，按节点读取 XMind 实际渲染：15 个主题标题可见；显式根/全设节点颜色、边框宽度、形状与对齐正确；未设置节点由 XMind 自身默认主题渲染，非 NewMind 烘焙；显式默认形状/对齐仍为显式属性。见 `evidence/xmind27-properties.png`、`evidence/xmind27-properties-rendered.json`。
- XMind 27 打开 8 节点 `qa-p0-final-export-visual.xmind`：六项全设的 6 个节点分别显示圆角/直角/椭圆、三种对齐、对应 fill/text/border 颜色与边框宽度；未设置节点为 XMind 自身默认主题；根主题为 XMind 自身默认蓝色。见 `evidence/xmind27-visual.png`、`evidence/xmind27-visual-rendered.json`。
- 自动测试中 P0-1 单 Sheet 导入/关系线颜色/关系线-外框-主题往返、显式样式六态、SVG 导出、拖拽/选中回归均继续通过；本轮没有修改布局、数据版本、格式或运行时依赖。

## 6. 自动测试、构建与代码评审

- `npm test`：16 个测试文件、259 项全部通过（含 `view-integration` 79 项、`xmind` 10 项、`topic-style` 16 项；仅有 jsdom 未安装 canvas 的 `getContext` 提示，不影响断言）。
- `npm run build`：`tsc -noEmit -skipLibCheck` + esbuild 通过，`main.js` 209.3kb；`npm run smoke` 通过（视图 1、命令 32、ribbon 1、事件 4）。
- code-review 的 Standards/Spec 两轴审查发现并处理了：成功操作后结果展示抛错被误报为失败、缺少“未设置填充”编辑测试、颜色字段解析重复、结果组件多余类型、README 计数过期、测试 fixture 重复 helper；焦点守护修复是联合真机复验发现后在同一 integration 分支补入的。

## 7. 覆盖限制与未验项

1. **只实测 XMind 27**。本机未安装 XMind 26，不声称 XMind 26 通过。
2. **未使用真实读屏软件听读**。本轮读取了真实 Obsidian 的 Chromium accessibility tree，确认 dialog 名称/描述、10 个 listitem 和关闭按钮的可访问名称，并用真实键盘事件验证 Tab、Escape、关闭与焦点恢复；没有 NVDA/JAWS 人工朗读记录。
3. **最终包的列表滚动通过真实 DOM 滚动验证**：列表区 `overflow-y:auto`、`scrollHeight=460`、`clientHeight=358`，滚动到底后 `scrollTop=102`、外层模态不滚动、标题/摘要/关闭按钮固定；未把物理滚轮事件作为本轮最终包结论，键盘 Tab 与焦点行为已实测。
4. **F3 覆盖了直角/圆角/椭圆、浅色/深色、未设置填充继承与空白节点**，在 45% 缩放、最大化窗口中验证；未穷举所有缩放比例，其余缩放/平移/多行增长由 jsdom 测试覆盖。
5. **原生 XMind 27 椭圆未单独造夹具**；原生圆角/直角与不支持的圆形已验证，圆形按原规则降级且不映射为椭圆。
6. **原生渐变/字体未在 XMind 27 中逐一重造**；渐变、半透明、非法颜色与字体降级的字段级行为已通过合成夹具及边界测试覆盖，真机复验重点是原生不透明八位色、半透明变体、形状降级和完整提示。
7. XMind 27 全新 profile 的首次启动流程需要经过产品引导并关闭登录窗口后才能本地使用；本轮未登录任何账号，所有文件均在本机打开。这属于产品首启流程，不是 NewMind 改动。

## 8. 证据索引

证据根目录：`tmp/qa-p0-final-20261224-v2/`。

| 用途 | 路径（相对证据根目录） |
| --- | --- |
| 受测包 | `reference/package/{main.js,styles.css,manifest.json}` |
| F1 原生/半透明/多降级落盘校验 | `evidence/import-style-audit.json`；`vault/qa-p0-final-native.md`、`vault/qa-p0-final-native-alpha.md`、`vault/qa-p0-final-many-warning.md` |
| F2 原生导入、半透明导入、多警告、零警告、导出警告 | `evidence/obs-interop-{native,native-alpha,multi-warning,multi-warning-button,clean,export-warning}.json`；`evidence/obs-f2-native-import-dialog.png`、`obs-f2-multi-warning-dialog.png`、`obs-f2-export-warning-dialog.png` |
| F2 10 条警告与滚动/键盘/焦点/可访问树 | `evidence/obs-interop-many-warning.json`；`evidence/obs-f2-many-warning-dialog-scrolled.png`；`evidence/obs-f2-many-warning-ax.json` |
| F3 五种编辑状态计算样式、提交与持久化 | `evidence/obs-f3-results.json`；`evidence/obs-f3-edit-rect.png`、`obs-f3-edit-f3-rounded.png`、`obs-f3-edit-f3-ellipse.png`、`obs-f3-edit-f3-inherit-fill.png`、`obs-f3-edit-f3-blank.png`、`obs-f3-committed.png` |
| F3 编辑期间 SVG/PNG 无编辑 UI | `evidence/f3-export-audit.json`；`vault/qa-p0-final-ui-f3-final.svg`、`.png` |
| N→X 原始归档、六态与视觉渲染 | `evidence/archive-export-audit.json`；`evidence/xmind27-visual.png`、`xmind27-visual-rendered.json`、`xmind27-properties.png`、`xmind27-properties-rendered.json` |
| P0-1 单 Sheet 导入/导出与关系线/外框/主题/浮动 | `evidence/obs-interop-single-sheet.json`；`evidence/archive-export-audit.json` |
| 环境与版本 | 本报告第 1 节；`evidence/obs-launch-after-trust.png`；XMind 27 安装版本取自可执行文件版本信息 |
