# P0-2 验收报告：六项显式主题样式 × XMind 真实互导

- 验收日期：2026-12-22
- 验收对象：`G:\code\demo\NewMind`，固定基线 `dev / 197691cd1d719c96056651bb26eb332cad21bdaa`
- 结论：**不通过（基线存在阻断方向 1 颜色验收的缺陷）**。方向 2（NewMind → XMind）六项样式通过；方向 1（XMind → NewMind）非颜色字段可保留，但 XMind 27 原生保存的颜色全部被拒绝；方向 3 的导出降级通过，导入提示截断与编辑态外观不一致需主线处理。
- 本轮只做隔离验收和取证，**没有修改 `src/`、`tests/`、XMind 安装目录、现有插件包或真实 Obsidian 库，也没有修复任何缺陷**。

## 1. 基线、版本与隔离

| 项目 | 核对结果 |
| --- | --- |
| Git | `dev`，`HEAD=197691cd1d719c96056651bb26eb332cad21bdaa`；验收前后 `src/`、`tests/` 无改动 |
| 安装到测试库的 `main.js` | 210497 字节，SHA256 `6B062EEDF936EE57F13A38E595AE9A849EC921EBE8CF73F3925EC9159277A71D`，与 `git show 197691c:main.js` 落盘副本 `tmp/qa-p0-2-20261222/reference/baseline-main-from-git.js` 一致 |
| 安装的 `manifest.json` | 305 字节，SHA256 `666D55232CF7FFA173BBA5D305E6FE1775E0EAD4DD02E683B03403AA9A49C8F4`，与基线一致；v2.0.0，minAppVersion 1.5.0 |
| 安装的 `styles.css` | 17224 字节，SHA256 `EA3F1D21783A00D22BCB5B626D8DB13916D5C2805D0C7913BFB672AA65B2A54E`，与基线一致 |
| Obsidian | 1.15.1；只为验收启动隔离 profile `tmp/qa-p0-2-20261222/obsidian-profile`，一次性测试库 `tmp/qa-p0-2-20261222/vault`。未向真实库写入，也未复用/改动已有 `tmp/acceptance-vault` |
| XMind | `G:\program\XMind\Xmind.exe`，安装版 27；UI 27.01.05089，文件 ProductVersion `27.1.5089.202611160719`。隔离 profile `tmp/qa-p0-2-20261222/xmind-profile`。**未取得 26 版，仅实测 27，不声称 26 通过** |
| 取证方式 | 实际应用完成写入并落盘后才记通过：Obsidian 侧核对真实按钮/受信任输入、DOM/计算样式和保存后的测试库文件；XMind 侧核对真实 UI 操作后的文件更新、应用保存的原生归档、XMind 打开导出文件后的截图及渲染 DOM。仅“派发成功”或单张截图不作为通过依据 |

证据根目录（下称 `E/`）：`G:\code\demo\NewMind\tmp\qa-p0-2-20261222\evidence`。  
一次性夹具/产物根目录（下称 `Q/`）：`G:\code\demo\NewMind\tmp\qa-p0-2-20261222`。  
验收脚本均为 `Q/scripts/` 下的临时 QA 脚本，不属于产品代码。所有日期为 2026-12-22。

## 2. 结果总览

| 方向 / 类别 | 结果 | 说明 |
| --- | --- | --- |
| 1. 真机 XMind 27 创建并保存 → 导入 Obsidian | **失败** | 原生不透明颜色也无法导入；部分非颜色覆盖可保留；原生圆形的降级提示被截断 |
| 2. NewMind 六项样式设置/保存/导出 → 真机 XMind 27 打开 | **通过** | 六项全覆盖，部分覆盖、显式等于默认、未设置为继承均有原始归档证据；三种形状、三种对齐、颜色/边框宽度在 XMind 中实际渲染 |
| 3a. 降级：NewMind 专有字体字段导出到 XMind | **通过** | 其余六项保留；专有字体字段不写入、不烘焙；单条可读提示；XMind 正常打开 |
| 3b. 降级：XMind 半透明填充导入 | **通过（有覆盖限制）** | 半透明填充被忽略且有提示，不崩溃；未对该分支同时叠加其他支持字段做实证，见限制 |
| 3c. 降级：XMind 不支持形状导入 | **失败（提示不可见）** | 其余支持字段保留、无崩溃，但第四条警告未显示，用户侧等同于静默丢弃形状 |
| 4. 画布 / 选中 / 编辑 / 拖拽预览 / SVG / PNG 一致性 | **部分失败** | 画布默认态、SVG、PNG 一致；选中和拖拽有需要记录的覆盖/透明差异；**编辑态白底遮住主题样式，列为 F3** |

## 3. 方向 1：真机 XMind 27 → NewMind

### 3.1 原生夹具如何产生

在 XMind 27 新建并重命名分支，使用其真实样式检查器设置，逐次应用并保存。最终归档 `Q/vault/qa-p02-20261222-native-xmind27.xmind` 138591 字节，SHA256 `B8ED223078B3A8069DB1D23EDC43FCD77B53CA73C8ADF1515ED95B3FD9696083`；证据副本与解包内容在 `E/native-xmind27/`。保存后由 Obsidian NewMind 自身“导入 .xmind”入口导入，结果见 `E/import-native-final-result.json`，落盘 Markdown `Q/vault/qa-p02-20261222-native-xmind27 2.md`，画布截图 `E/obs-native-xmind27-imported.png`。

`E/xmind-archive-raw-style-audit.json` 是从实际归档解出的原始属性；主要取证截图：`E/xmind27-native-final-before-save.png`（保存前画面）、`E/xmind27-alpha50-saved.png`（半透明变体保存后画面）。

### 3.2 原生归档实际值

XMind 27 在真实保存时，即使颜色完全不透明，也把本地颜色写成 **8 位十六进制 `#RRGGBBAA`**（例如 `#FFD966FF`）；`content.json` 中主题级 `style` 与 `theme` 均在。原生夹具各节点实际本地覆盖如下（未写出的字段没有本地覆盖，继承主题/层级）：

| 节点 | 真机 XMind 保存的本地 style 原始属性 | 导入后 NewMind style |
| --- | --- | --- |
| 中心主题 | 无 `style`（`hasStyle=false`） | 无 style；保持继承，未误写覆盖 |
| `XMind六项显式` | `svg:fill=#FFD966FF`、`fo:color=#7F0000FF`、`border-line-color=#1565C0FF`、`border-line-width=8pt`、`shape-class=org.xmind.topicShape.rect`、`fo:text-align=right` | 仅 `{borderWidth:8, shape:"rect", align:"right"}`；三个颜色全部丢失 |
| `仅填充` | 仅 `svg:fill=#E8F5E9FF` | 无 style；显式填充丢失，非有意写成默认 |
| `文字色+边框色` | `fo:color=#00695CFF`、`border-line-color=#6A1B9AFF`、`border-line-width=3pt`、`shape-class=org.xmind.topicShape.roundedRect` | `{borderWidth:3, shape:"rounded"}`；文字色、边框色丢失。宽度 3pt 是 XMind 在设置边框色后实际写入本地的值，非测试者推断；默认圆角是显式覆盖并被保留 |
| `宽度+椭圆+居中`（实际选择的是圆形） | `border-line-width=5pt`、`fo:text-align=center`、`shape-class=org.xmind.topicShape.circle.compact`；没有本地填充/文字色/边框色覆盖 | `{borderWidth:5, align:"center"}`；圆形形状被忽略；没有显示关于形状的警告 |

说明：XMind 原生形状画廊中点击的是圆形，保存为 `org.xmind.topicShape.circle.compact`，截图也是正圆；因此本夹具验证的是“不支持的其它形状降级”，**不把该节点算作原生椭圆已验**。原生 `roundedRect` 与 `rect` 已实测；原生椭圆、渐变、原生字体等其他显式属性未实测，见限制。

### 3.3 逐项判定

| ID | 检查 | 预期 | 实际 | 判定 |
| --- | --- | --- | --- | --- |
| I-01 | 根主题无覆盖 | 导入后无 style，继承默认 | 无 style | 通过 |
| I-02 | 六项全显式 | 保留 `#FFD966/#7F0000/#1565C0`、8、rect、right | 仅保留宽度 8、rect、right；三颜色丢失 | **失败 F1** |
| I-03 | 只覆盖填充 | 仅 fill 保留 | 整段 style 消失 | **失败 F1** |
| I-04 | 只覆盖文字色+边框色（XMind 同时写入 3pt 与圆角） | 颜色与宽度/圆角保留 | 颜色丢失；宽度 3、圆角保留 | **失败 F1**；非颜色字段独立保留 |
| I-05 | 宽度 5pt + 居中 + 不支持圆形 | 保留宽度/对齐；忽略圆形且给出可读警告 | 宽度/对齐保留；圆形未导入；最终的 UI 提示中没有形状警告 | **失败 F2**（其余字段保留、无崩溃） |
| I-06 | 原生半透明填充 `仅填充` 变体 | 忽略半透明填充并有可读警告，不崩溃 | 实际保存 `svg:fill=#E8F5E980`（XMind UI 50% 不透明度）；导入后无 style；提示为“不是不透明纯色 #RRGGBB” | 降级语义通过；该分支无其他支持字段，不能据此证明“半透明+其他字段”保留 |

半透明变体归档 `Q/vault/qa-p02-20261222-native-alpha.xmind`，SHA256 `4BE2F92923B2F361C5D8A635CA992BE7FB31E9324D2E65A0077469EBF4B72BBD`；结果 `E/import-native-alpha50-result.json`，落盘 `Q/vault/qa-p02-20261222-native-alpha.md`；真实调色板/50% 前后截图 `E/xmind27-alpha-palette.png`、`E/xmind27-alpha-after-opacity50.png`、`E/xmind27-alpha50-saved.png`。该归档中 `XMind六项显式` 仍保留不透明色 8 位值，也同样被拒。

Observed warning（最终原生夹具，仅一条 Notice、内部前三组警告）：`已导入 1 张画布；主题样式降级：「XMind六项显式」、「仅填充」（2 个主题）的填充不是不透明纯色 #RRGGBB，已忽略。；…文字颜色…；…边框颜色…`。没有第四组形状警告。这里不是多次 Notice 刷屏：收集器已按问题种类归并，但视图层截断了警告。

## 4. 方向 2：NewMind → 真机 XMind 27

### 4.1 六项全覆盖与真实视觉效果

`Q/vault/qa-p02-20261222-export-visual.xmind` 是基线 NewMind 通过真实导出命令从测试文档写出的文件。原始归档审计见 `E/xmind-archive-raw-style-audit.json`：六个子主题各自只有六个支持属性，根和“未设置：应保持 XMind 默认主题”均无 style。XMind 27 打开后的截图 `E/xmind27-export-visual.png`，应用层渲染取证 `E/xmind27-export-visual-rendered.json`。

| 主题 | NewMind 显式设置 | XMind 打开后的实际渲染抽查 |
| --- | --- | --- |
| 圆角·居中 | fill `#FFF8E1`、text `#4E342E`、border `#6D4C41`、宽度 3、rounded、center | 米黄底/深棕字/棕框，`geometryKind=rounded`，border 3px，text align center |
| 直角·左对齐 | `#E3F2FD` / `#0D47A1` / border `#1565C0` / 8 / rect / left | 浅蓝底/深蓝字/蓝框，rect，8px，left；截图直角、粗边清楚 |
| 椭圆·右对齐 | `#E8F5E9` / `#1B5E20` / border `#2E7D32` / 5 / ellipse / right | 椭圆，5px，right；截图椭圆、右对齐及颜色可见 |
| 圆角·左对齐 | `#6A1B9A` / `#FFFFFF` / border `#EC407A` / 7 / rounded / left | 紫底白字粉框，rounded，7px，left |
| 直角·右对齐 | `#FCE4EC` / `#880E4F` / border `#AD1457` / 4 / rect / right | 粉底酒红字深红框，rect，4px，right |
| 椭圆·居中 | `#006064` / `#FFFFFF` / border `#FB8C00` / 6 / ellipse / center | 深青底白字橙框，ellipse，6px，center；截图椭圆完整 |
| 未设置项 | 不应写任何本地 style | 原始 `hasStyle=false`；XMind 中呈现其自己的灰色底/黑字/黑边默认主题，而非 NewMind 默认值被烘焙写入 |

证据包括六个子主题及根/未设置项共 8 个主题。XMind 中根节点的蓝色（`rgb(57,73,171)`）来自 XMind 自身主题，不应误归因于 NewMind 导出了根覆盖；原始归档明确根无 style。XMind 渲染 DOM 报告各主题几何命令分别为 rect `M/L/Z`、rounded `M/C/L/Z`、ellipse `M/C/Z`，且实际截图与计算颜色、字色、对齐、边框宽度一致。

### 4.2 原始属性隔离与显式等于默认

`Q/vault/qa-p02-20261222-export-properties.xmind`（截图/渲染证据 `E/xmind27-properties-open.png`、`E/xmind27-properties-rendered.json`，原始审计同上）含 15 个主题，逐项设置以证明不会互相烘焙或抹除：

| 设置类型 | 原始本地 style（除此之外没有其他属性） |
| --- | --- |
| 仅 fill / 仅 text / 仅 border / 仅 width | `svg:fill=#D1C4E9` / `fo:color=#0D47A1` / `border-line-color=#C62828` / `border-line-width=8pt`，样式彼此不携带其他键 |
| 两两组合抽查 | fill `#FFF3E0` + text `#4A148C`；border `#00695C` + width `6pt` |
| 仅 shape | rounded（显式取默认）→ `roundedRect`；rect → `rect`；ellipse → `ellipse` |
| 仅 align | left → `left`；center（显式取默认）→ `center`；right → `right` |
| 全六项 | `#1565C0/#FFFFFF/#FFB300/6pt/rect/left` 同时存在 |
| 未设置 | `hasStyle=false`，无 style |

根主题显式设为六项默认 `#FFFFFF/#000000/#000000/2pt/rounded/center`，原始归档完整保留六键；子项的“显式等于默认”（例如显式 rounded、显式 center）也真实写入。未覆盖项不产生本地 style。

### 4.3 在 NewMind 真实 UI 设置后保存导出，再由 XMind 打开

在隔离 Obsidian 的 NewMind 真实检视窗/样式控件中输入，提交并保存出的 Markdown 取证副本 `E/saved-ui-matrix.md` 是权威实测值；再经真实导出得到 `Q/vault/qa-p02-20261222-ui-matrix.xmind`。XMind 27 打开截图 `E/xmind27-ui-matrix.png`，XMind 实际渲染 DOM `E/xmind27-ui-matrix-rendered.json`。原始归档与 NewMind 文档、XMind 计算视觉三方核对：

- 八主题：根无 style；`六项全设：…` 六项全有；`椭圆右对齐…` 六项全有；`仅改填充，其余继承` 只有 fill；`显式等于默认…` 六项全有且等于默认；`先全设，再局部恢复默认` 只剩 textColor `#4A148C`、borderColor `#6A1B9A`、align right；`全设后清除主题样式` 与 `未设置，保持继承` 均无 style。
- 六项全设节点：原始 `svg:fill=#FFD966`、`fo:color=#7F0000`、`border-line-color=#1565C0`、`border-line-width=6pt`、`shape-class=rect`、`fo:text-align=left`；XMind 计算背景 `rgb(255,217,102)`、文字 `rgb(127,0,0)`、边框 `rgb(21,101,192)` 6px、直角、左对齐。
- 椭圆/右对齐节点：原始/计算 fill `#1B5E20`、text `#FFFFFF`、border `#FF80AB`、4pt/4px、ellipse、right；XMind 渲染为椭圆路径。
- 显式等于默认节点：原始完整六键 `#233ED9/#FFFFFF/#FFFFFF/2pt/roundedRect/center`；XMind 渲染 `rgb(35,62,217)`、白字白框 2px、圆角、居中，未因等于默认而省略。
- 仅改填充节点原始只有 `svg:fill=#D1C4E9`；XMind 显示淡紫底，但文字深灰、圆角、左对齐、深色细边来自 XMind 主题。局部恢复默认节点原始只有三项且 XMind 显示灰底/紫字/紫框/右对齐，未携带已清除的 width/shape 等。

### 4.4 导出降级：NewMind 专有字体字段

`Q/vault/qa-p02-20261222-export-fallback-newmind.xmind` 由基线导出入口对含专有字体字段的夹具实际生成。单条 Notice 取证 `E/export-fallback-n2x-notices.json`、`E/obs-export-fallback-n2x-notice.png`：

> 已导出 qa-p02-20261222-export-fallback-newmind.xmind；主题样式提示：「斜体字重+六项支持」、「仅字体专有字段」（2 个主题）的字体、字号、字重或文字装饰暂不支持写入 .xmind，已忽略。

一条汇总提示、两主题归并，无刷屏、无崩溃。原始归档：根无 style；`斜体字重+六项支持` 只写入六项支持值 `#FFE0B2/#4E342E/border #E65100/4pt/ellipse/left`，没有把 proprietary fontWeight/fontStyle 编码为 XMind 键；`仅字体专有字段` 完全没有 style，未烘焙成任何六项覆盖。XMind 27 打开截图 `E/xmind27-export-fallback-n2x.png` 与渲染 `E/xmind27-export-fallback-n2x-rendered.json` 显示第一节点保持六项样式、第二节点按 XMind 默认渲染，形状/对齐/颜色正常。

## 5. 画布、选中、编辑、拖拽与导出一致性

在隔离 Obsidian 的一次性状态探针 `qa-p02-20261222-ui-states-probe` 上取同一份含八主题的六项 UI 文档。画布默认态截图 `E/obs-state-default.png`；全部 DOM/样式/像素取证在 `E/obs-state-*.json`、`E/ui-states-export-dom-audit.json`、`E/ui-states-export-png-pixels.json`。

| 状态 | 预期/检查点 | 实际观察 | 判定 |
| --- | --- | --- | --- |
| 默认画布 | 八主题显式样式按 NewMind 渲染，未覆盖继承 | 默认截图可见圆角、直角、椭圆、三种对齐、三色及边框粗细；SVG 原始节点与 UI 文档逐项一致 | 通过 |
| 选中态 | 选中不应改写显式值；记录选中外观覆盖 | 真实点击选中 `六项全设…` 后 `selectedId` 改变；底层节点 rect 仍 `fill=#FFD966 stroke=#1565C0 stroke-width=6 rx=0`，所有文字 fill/anchor 未变；新增独立白色选中 halo（`stroke=#FFFFFF`, 2 world px, opacity 0.9, 外扩）。截图中白 halo、格式条和检查器叠加在主题外观上，可能削弱低宽度彩色边框的视觉辨识，但不属于数据改写 | 通过，记录选中 chrome 差异；截图 `E/obs-state-selected-all.png`、raw `E/obs-state-selected-all.json` |
| 编辑态 | 编辑应仍保持主题的填充/形状/文字观感 | 对选中节点按 Space 实际进入编辑，`editingId=ui-all`，TEXTAREA 获得焦点并含原文。SVG 底层样式仍在，但真实 textarea **计算背景为不透明白色 `rgb(255,255,255)`**，截图中金黄底 + 蓝框 + 直角被不透明白底矩形和格式条遮住；文字仍深红左对齐/衬线感/字重。输入追加文字并 Enter 提交后样式恢复，文本更新 | **失败 F3**；`E/obs-state-editing.png`、`E/obs-state-editing-typed.png`、`E/obs-state-edited-committed.png` 及对应 json；仅探针节点文本已通过测试库 store 还原后再导出 |
| 拖拽预览 | 预览卡应带同一节点样式；记录透明/高亮覆盖 | 受信任按下/移动/释放真实生成 `dragIndicator` 与一张 `.newmind-drag-card`。采样 `ui-all`：卡 `background rgb(255,217,102)`、`color rgb(127,0,0)`、`text-align:left`、`border-radius:0`、`outline:rgb(21,101,192) solid 1.95px`（计算值按 CSS 像素取整显示 1px），文字字体/字重/字号/内边距与原画布匹配。为让预览跟随，卡 opacity 0.7，同时原节点 opacity 0.3；重叠节点/连线可透见。释放后预览消失、原节点恢复，文档仍 8 主题未改内容 | 通过，记录有意透明及 CSS 像素取整；截图 `E/obs-state-drag-preview.png`、`E/obs-state-after-drag.png`；仅实测该代表节点，未把每个形状/边框宽度都拖一遍 |
| SVG 导出（真实命令） | 应保留六项且不带编辑 UI/选中 chrome | `E/ui-states-export.svg` 4523 字节，2078×1146，深色背景 `#0D0D0D`；恰好 8 个节点形状 + 1 个背景 rect。各主题 rect/ellipse 类型、rx、fill、stroke、stroke-width 与 UI 文档一致；`ui-all` rect rx0 `#FFD966`/`#1565C0` 6；椭圆 `<ellipse>` `#1B5E20`/`#FF80AB` 4；显式默认 `#233ED9`/`#FFFFFF` 2；三对齐文字锚点 start/middle/end 与文字颜色全部匹配。无选中 halo | 通过 |
| PNG 导出（真实命令） | 应与 SVG/画布默认态外观一致，像素密度按实现缩放 | `E/ui-states-export.png` 534895 字节，PNG IHDR 4156×2292 = SVG 2×。视觉检查八节点同画布；像素精确匹配统计每个主题内部面的 fill/text 及可见边框精确 RGB 均存在。`ui-all` 蓝框在 2× 图上中心列 90..101 行恰 12px=`6×2`；白边框/紫框分别 4px=`2×2`；椭圆边缘橙粉边框带抗锯齿，纯色 7px + 两侧混合过渡与 8px 理论宽度吻合；无主题样式丢失/替换成默认覆盖 | 通过 |

编辑态白底只在编辑中出现，提交后恢复，因此不判为导出或保存数据丢失；但按“编辑外观一致”的验收口径是可见缺陷。其疑似与 P0-1 所涉 UI/CSS 范围交叠，交由主线定位和安排合入顺序，本轮未修改。

## 6. 缺陷与复现记录（仅记录，不热修）

严重级别为本报告建议：P1 高（核心场景的明显数据丢失）；P2 中（特定降级/提示或外观问题）。

### F1 — P1（高）：XMind 27 原生保存的不透明颜色因 8 位 `#RRGGBBAA` 被全部拒绝

- **复现**：XMind 27 新建，给任一分支设置填充/文字色/边框色并保存；或直接用 `Q/vault/qa-p02-20261222-native-xmind27.xmind`，在基线 NewMind 导入。检查 `content.json` 原始 style、Obsidian 导入后 Markdown、Notice。
- **最小样例**：仅填充 `#E8F5E9`，XMind 原生写入 `svg:fill=#E8F5E9FF`；导入后该主题无 `style`。更完整的 `XMind六项显式` 六项中三色全丢。
- **预期**：不透明 8 位颜色（alpha=FF）解析为六位颜色并保存为显式 fill/textColor/borderColor；不产生“不是不透明纯色”的降级提示。
- **实际**：所有原生保存的颜色（包括 alpha FF 完全 opaque）被视为非法；只丢颜色，width/shape/align 在各自独立逻辑中保留；提示误称“不是不透明纯色 #RRGGBB”。在实际 XMind 27 流程中这是常态路径，不只是边界降级。
- **疑似位置**：`src/model/xmind.ts:42` `COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/` / `isOpaqueHexColor` 仅接受六位；导入样式 `importTopicStyle` 的 fill/text/border 三处（同文件约 208–261 行）只做该判定。导出仅写六位并非本缺陷原因，XMind 打开正常，是 XMind 自己保存时改写为 8 位。
- **回归建议**：接受 `#RRGGBBAA` 且 `AA=FF` 作为不透明；真正 alpha<FF 才走 fill-effect/fill-invalid 降级；验证所有原生不透明颜色。修复属主线，本轮未改。

### F2 — P2（中）：导入警告只显示前三条，第四条及以后静默丢失提示

- **复现**：用上述原生夹具（含三类不支持颜色 + 一个不支持形状）真实导入，观察唯一 Notice 与 `E/import-native-final-result.json`；或直接查看落盘导入 style 已无 shape，而 Notice 无形状警告。
- **预期**：圆形 `circle.compact` 被忽略时仍通知用户该主题的形状未导入；可按主题/种类分组，但不能完全省略。其余 width=5pt、align=center 继续保留且无崩溃。
- **实际**：底层问题归并存在，但最终 Notice 只有 fill/text/border 三组警告；B4 的 `shape-invalid` 位于第四组，未呈现。用户看到样式少了一项却无提示，属于静默降级。
- **疑似位置**：`src/view/newmind-view.ts` `importXMindFile()` 中 `result.warnings.slice(0, 3)`；导出路径同样对 `exportWarnings.slice(0, 3)`。可能的多余警告种类会重复 F2；本轮导出 fallback 只有一条所以通过。
- **回归建议**：不要固定丢弃第 4 条以后警告；提供完整可访问的警告列表/可展开详情或持久通知，保持归并以免刷屏。此为提示层修复方向，不要求 QA 本轮实现。

### F3 — P2（中）：Obsidian 编辑态白底/白输入框遮住主题填充、形状和边框

- **复现**：隔离 Obsidian 1.15.1 默认主题，用基线 NewMind 打开含六项全设的节点，选中后按 Space（或正常通过双击进入编辑，若可用）观察 textarea。证据 `E/obs-state-editing.png/.json`、`E/obs-state-editing-typed.png/.json`。
- **预期**：编辑期间仍能看到主题填充色、文字色、形状/圆角或边框等核心外观，至少背景透明或与节点样式一致。
- **实际**：编辑控件计算 `background-color: rgb(255,255,255)`，不透明白底覆盖金黄底和圆角/蓝框；仅文字色和内容仍正确。提交后外观恢复，显式值未丢。
- **疑似位置**：`styles.css:286-299` `.newmind-node-editor { background: transparent; ... border-radius:16px; }` 被 Obsidian 默认 textarea/input 的主题规则以更高优先级或后置覆盖；也可能需要视图层对计算形态作适配。与 P0-1 的 UI/CSS 工作面可能重叠，未确认 P0-1 是否已包含同类修复。

### 非缺陷观察（避免误报）

- XMind 导出后根节点的蓝色主题外观、未显式设置的子主题灰色外观，是 XMind 主题默认值；原始归档证实 NewMind 没有为它们写本地 style。
- 原生 `org.xmind.topicShape.circle.compact` 是 XMind 的圆形，不是 `ellipse`；忽略形状本身符合只支持 rounded/rect/ellipse 的范围，问题在 F2 未告知，而非未把圆形映射成椭圆。
- 选中 halo、拖拽预览的 30%/70% 透明是 UI chrome/预览反馈；它们与数据覆盖不同。已记录实际差异，不将覆盖误写成模型变化。
- 真实 CUA 输入并非每次都可靠产生效果；本报告中判定“通过”的实机项均以文件/归档/DOM/像素或真实保存后的应用状态交叉确认，未把仅派发成功当通过。

## 7. 覆盖限制与未验项

1. **只实测 XMind 27**。本机无 XMind 26；未安装或改动 XMind，不声明 26 兼容结果。
2. **方向 1 的颜色矩阵被 F1 阻断**：所有原生保存颜色均走同一失败路径，已覆盖不透明填充、文字色、边框色与半透明填充；未对每种颜色/每个形状逐一重复证明，也没有把任何原生颜色导入项记为通过。
3. **原生 XMind 创建的部分组合未取得可靠夹具**：原生圆形被验证为“不支持形状降级”，但原生创建的椭圆未单独完成；原生显式选择等于默认的左对齐/圆角中，圆角由 B3 确认显式保留，左对齐默认点击未被 XMind 写入本地 style，不能当作原生显式默认左对齐已验。显式等于默认的强证据主要来自方向 2（NewMind UI 实际写入、原始导出归档、XMind 渲染）。
4. **原生渐变未实测**。本轮通过真实 XMind UI完成半透明填充和原生圆形降级；没有可靠做出并保存原生渐变填充夹具，也没有用代码绕开应用伪造“真机渐变”。XMind 原生其他显式样式（如字重/斜体等）未逐一造夹具；NewMind 专有字体字段导出降级已实测通过。渐变和原生字体导入需人工补夹具或在后续回归补齐，不记为通过。
5. **半透明与其他字段的组合保留未实证**：字面要求“其余支持字段保留”，原生圆形案例已证 width5/aligncenter 保留；半透明分支只有 fill，根据源码独立判定可推断但不把推断当实测，建议联合回归增加“alpha fill + textColor + border/width/shape/align”同节点夹具。
6. 编辑、拖拽和 SVG/PNG 一致性以 UI 状态矩阵中的代表节点实测；未穷举每个颜色/三种形状的编辑和拖拽。PNG 对颜色/边框宽度用了像素统计，形状/对齐由 SVG 原始几何/文本锚点和 PNG 目视对照，不声称对每个抗锯齿像素做完全相等逐像素比对。

## 8. 与 P0-1 合入后的联合复验建议

1. **版本封样**：P0-1 合入后在 `dev` 新提交上重新记录 `git rev-parse HEAD`，从该提交重新构建/复制受测包，记录 `main.js/styles.css/manifest.json` SHA256；再建全新的隔离 profile/vault，不复用本报告基线库中的缓存或已保存状态，不覆盖本报告证据/夹具。本报告不可被视作 P0-1 版本的通过结论。
2. **先验只读夹具**：将 `E/native-xmind27/qa-p02-20261222-native-xmind27.xmind` 与 `Q/vault/qa-p02-20261222-native-alpha.xmind` 复制进新 vault，按同样导入入口复验。F1 修复后预期根仍继承、B1/B3 三色恢复且与 width/shape/align 同时存在、B2 原生不透明填充恢复、alpha 变体仅忽略半透明 fill。若是 P0-1 与互导修复分属并行分支，应在联合集成分支按各自职责判定，不在 QA 侧合并代码。
3. **F2 提示回归**：同一原生夹具应出现可读的形状降级信息且用户可完整获取；三色错误警告消失；再加一个含超过三种独立不支持属性的临时夹具，验证不会截断或刷成多条 Notice。保持不崩溃、其他字段保留。
4. **F3 外观回归**：在隔离 Obsidian 1.15.1 用真实键盘进入六项全设节点编辑，检查 textarea 计算背景/边框与截图，确认白色遮罩消失且文字色/形状仍可见；提交后样式不变。再跑 SVG/PNG，确认 P0-1 样式改动未改变导出默认态、选中 halo 只存在于画布 UI、不让未覆盖字段烘焙。
5. **N→X 不回归**：保存/导出 `ui-matrix.xmind` 与 `export-properties.xmind` 同类场景，重新审计原始归档（部分、显式默认、清除、未设置）并在 XMind 27 打开截图。F3 CSS 修改不应影响 XMind 互导，F1/F2 解析/提示修改不应改变导出六键。
6. **补齐人工夹具**：如能取得 XMind 26 或需关闭限制，增加原生 26 同流程、XMind 真实原生椭圆、原生渐变填充、原生其他不支持显式样式，以及 alpha fill 与其他五项同节点的组合。若主线修 F1 时选择做兼容标准化，须确认原生 8 位与自身六位导出、显式默认值双向都保持；以上为建议，本轮不实施修复、不 push、不合并。

## 9. 证据索引

| 用途 | 路径（均在 `G:\code\demo\NewMind\` 下） |
| --- | --- |
| 基线包/构建信息 | `tmp/qa-p0-2-20261222/reference/baseline-main-from-git.js`；测试库 `.obsidian/plugins/newmind/{main.js,styles.css,manifest.json}` |
| NewMind UI 真实值 | `tmp/qa-p0-2-20261222/evidence/saved-ui-matrix.md`；`tmp/qa-p0-2-20261222/vault/qa-p02-20261222-ui-matrix.xmind` |
| 六项视觉/独立属性夹具 | `tmp/qa-p0-2-20261222/vault/qa-p02-20261222-export-{visual,properties}.xmind`；原始审计 `tmp/qa-p0-2-20261222/evidence/xmind-archive-raw-style-audit.json` |
| XMind 打开 NewMind 导出 | `tmp/qa-p0-2-20261222/evidence/xmind27-export-visual.png`、`xmind27-export-visual-rendered.json`、`xmind27-ui-matrix.png`、`xmind27-ui-matrix-rendered.json`、`xmind27-properties-open.png`、`xmind27-properties-rendered.json`、`xmind27-export-fallback-n2x.png`、`xmind27-export-fallback-n2x-rendered.json` |
| 从 NewMind 导出降级 | `tmp/qa-p0-2-20261222/vault/qa-p02-20261222-export-fallback-newmind.xmind`；`tmp/qa-p0-2-20261222/evidence/export-fallback-n2x-notices.json`、`obs-export-fallback-n2x-notice.png` |
| 真机 XMind 保存的原生夹具与原始归档 | `tmp/qa-p0-2-20261222/evidence/native-xmind27/qa-p02-20261222-native-xmind27.xmind`、`native-xmind27/unpacked/content.json`；`tmp/qa-p0-2-20261222/vault/qa-p02-20261222-native-alpha.xmind`；`tmp/qa-p0-2-20261222/evidence/xmind27-native-final-before-save.png`、`xmind27-alpha50-saved.png` |
| 原生夹具导入结果/提示 | `tmp/qa-p0-2-20261222/evidence/import-native-final-result.json`、`import-native-alpha50-result.json`、`obs-native-xmind27-imported.png`；落盘 `tmp/qa-p0-2-20261222/vault/qa-p02-20261222-native-xmind27 2.md`、`qa-p02-20261222-native-alpha.md` |
| 画布状态机取证 | `tmp/qa-p0-2-20261222/evidence/obs-state-default.png`、`obs-state-canvas.png`、`obs-state-geometry.json`；同目录下 `obs-state-{selected-all,editing,editing-typed,edited-committed,drag-preview,after-drag}.{png,json}`（截图为同名 png + json；默认画布几何见 geometry，选中文本 paint 见 selected-all） |
| SVG/PNG 导出与核对 | `tmp/qa-p0-2-20261222/evidence/ui-states-export.svg`、`ui-states-export.png`、`ui-states-export-dom-audit.json`、`ui-states-export-png-pixels.json`、`obs-export-results.json` |
| QA 临时脚本 | `tmp/qa-p0-2-20261222/scripts/`（仅取证/只读核对/测试库夹具输入；不属于产品代码或交付包） |
