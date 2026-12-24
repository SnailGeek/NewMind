# NewMind

在 Obsidian 里画 **XMind 风格逻辑图（向右）** 的插件：一张图 = 一个专用 `.md` 文件。
深色画布、经典四色分支、`Tab` / `Enter` 直接长结构、折叠、备注、100 步撤销，数据仍是纯文本 Markdown。

![NewMind 渲染示例](docs/preview/preview-1x.png)

上图是 [`docs/examples/style-parity.newmind.md`](docs/examples/style-parity.newmind.md) 在插件里的实际渲染（与 XMind 截图 [`docs/style-reference.png`](docs/style-reference.png) 同尺寸 1:1 取景）：平均绝对差 3.49/255，差值 >30 的像素占 2.77%，内容框几何误差 ≤2px，残差集中在文字抗锯齿边缘。

## 当前支持的功能

> 数据格式已升级到 **v2**：单文件多 Sheet、富文本分段、标记/标签/图片/附件/关系线/外框/浮动主题等字段都能被严格校验并原样保存。v1 文件打开后仍可正常编辑，第一次保存会自动升级并写 `.bak`。对应的编辑 UI 正在按 wayfinder 地图逐票补齐，见「已知限制」。

**结构**
- 四种画布结构：向右逻辑图、向左逻辑图、思维导图、组织结构图（向下）；右侧属性面板切换，可叠加紧凑布局。
- 主题骨架：经典深色/经典浅色/活力/单色/海洋五套一键切换，属性面板可调全局字体、中心字号与分支线宽；文件只保存骨架引用与显式覆盖，切换实时生效并可撤销。
- 第 1–4 条分支依次为浅灰 `#F2F2F2`、红 `#F22916`、黄 `#F2B804`、蓝 `#233ED9`，颜色由分支顺序自动派生，第 5 条起循环。
- 中心主题 56px、分支 36px、子主题 28px；圆角 16px、连线 4px，父主题在子块中垂直居中。
- 关系线（两个主题之间可加文字；点击选中后拖两个圆形控制点调整曲线形状，Delete 删除）、外框（框住一个或多个主题）、概要（覆盖一段连续子主题）、标注（主题右上角的独立卡片）和浮动主题（自由摆放在画布任意位置）。
- 多 Sheet：一个 `.md` 内可放多张画布，顶部 Tab 切换、双击重命名、右键删除；每张 Sheet 独立保存结构、关系线、外框和浮动主题，Obsidian 里仍是一个笔记。

**编辑**
- `Tab` 加子主题、`Enter` 加同级、`Shift+Enter` 插父主题，新节点自动填占位文字并全选，直接打字覆盖。
- 双击或 `Space` 进入编辑，支持软换行（`Shift+Enter`），中文输入法组合期间不会误提交。
- 富文本：选中主题后浮动格式栏可设粗体/斜体/下划线/删除线、文字颜色；编辑时 `⌘B`/`⌘I`/`⌘U` 只作用于选中的字符，未选中则作用于整段。
- 主题样式：恰好选中一个普通主题时，右侧「主题属性」面板可设置填充色、文字色、边框色、边框宽度（1–12 整数）和圆角矩形/直角矩形/椭圆三种形状，并可逐字段恢复默认或一次清除整份样式；浮动格式栏的左/中/右对齐同样作为主题级显式覆盖（默认居中）。边框色和宽度任一显式设置就显示边框；形状切换不改变节点尺寸，椭圆内文字保持可见。只保存显式覆盖，不向子主题继承，也不修改连接线；每次设置、恢复或清除各记一步撤销。
- 媒体与链接：右键主题可加本地图片、附件、音频、公式和超链接；图片按主题宽度自适应并撑高主题，公式显示在文字下方，链接/附件/音频在图右下角显示可点击角标。`⌘K` 编辑链接，`⇧⌘I` 加图片。
- 属性面板：给主题加优先级/任务/旗帜/星标/表情/符号标记、逗号分隔的标签、待办勾选，以及给子主题加 `1/A/I` 编号。
- 右键主题：加关系线、外框、概要、标注、浮动主题；`⇧⌘R` 起关系线后点第二个主题，`⇧⌘B` 给选中主题加外框；Esc 取消未完成的关系线。
- `Delete` 删所选主题、`Backspace` 只删当前主题（子主题提升）、`⌥↑/⌥↓` 调序。
- 多选：`Shift` 点主题增减选择，`Shift` 拖空白处框选；拖动主题时落点按 XMind 的规则判定——目标主题上半=插到它前面、下半=插到它后面，右侧一块通道区=成为它的子级（追加到末尾），拖到远处空白=松手变成浮动主题。拖动过程中整张图按落点实时重排，目标位置显示 4px 蓝色插入条（子级目标是父主题描边加子级槽位插入条），被拖主题在原位淡化；`Esc` 中途取消，拖到画布边缘 48px 内自动滚动画布。多选后拖其中一个会整组按原顺序移动、只记一步撤销。中心主题不能改父子，按住中心主题拖动改为平移画布；`Ctrl/Cmd+C`、`Ctrl/Cmd+X`、`Ctrl/Cmd+V` 复制、剪切、粘贴子树（粘贴自动重新分配 ID）。
- 布局：右侧属性面板可切换逻辑图（向右/向左）、思维导图、组织结构图（向下）四种结构，并可打开紧凑布局；结构跟随文件保存，`.md` 仍是同一份文档。
- 方向键在主题间移动；多选时 `Delete` 一次删掉所有选中子树。
- 查找替换：`Ctrl/Cmd+F` 打开查找栏，可查主题与备注、上一个/下一个、替换全部；勾选「仅显示匹配分支」会把无关主题淡出。`Ctrl/Cmd+F` 之外的入口在命令面板「查找或替换主题」。
- 备注总览：命令面板「备注总览」列出所有带备注的主题，点一条跳回对应主题；状态栏显示当前图主题数。
- 大纲：命令面板「打开大纲」把整棵树列成缩进输入框，改字即时同步画布；`Tab` 缩进到上一个同级主题下，`Shift+Tab` 提升一级。
- 专注与演示：命令面板「切换专注模式」隐藏工具栏、属性面板、Sheet 栏与状态栏，`Esc` 退出；「开始演示」按深度优先逐条展示主题、备注与路径，方向键翻页，`Esc` 退出，演示不修改数据。

**视图**
- `⌘/` 折叠、`⇧⌘/` 全部折叠，折叠只隐藏不删数据。
- 拖拽平移、`⌘`+滚轮缩放、`⌘=`/`⌘-` 缩放、`⌘0` 实际大小、`⇧⌘0` 适应画布、`⌘R` 居中。
- 固定深色画布（`#0D0D0D`），与 XMind 经典深色样式对齐。

**数据**
- `.xmind` 互导：工具栏「导入 .xmind」把 vault 内的 XMind 文件转成同目录笔记（多 Sheet、层级、备注、标记、标签、概要、关系线、外框与图片资源尽力保留；主题的填充、文字色、边框色/宽度、三种形状和水平对齐按显式覆盖导入导出，仅接受不透明纯色，渐变、半透明、其他形状及暂不支持的字体/字号/字重等显式属性会忽略并给出可读提示；不支持的音频/公式/富文本也会提示）；「导出 .xmind」在当前笔记旁生成 XMind 26 可打开的文件，图片写入 `xap:resources`。
- 大纲互通：命令面板「导出 Markdown 大纲」「导出 OPML」把当前 Sheet 写成缩进列表 / OPML（含备注与链接）；「从 Markdown 大纲导入」「从 OPML 导入」把标题层级转成主题树并新建笔记。
- 图片与打印：命令面板「导出 SVG」「导出 PNG」按当前画布边界生成独立图片；「打印当前导图」打开打印窗口，按纸张缩放。
- 纯文本备注 + 右上角角标，`⌥⌘N` 打开弹窗编辑。
- `⌘Z` / `⇧⌘Z` 撤销重做（100 步历史）。
- 保存走 `Vault.process` 原子读改写；磁盘被外部修改时拒绝覆盖并提示，可显式确认覆盖。
- 未知字段、高版本文件、重复 ID 一律拒绝渲染并保持只读，绝不静默丢数据。

## 安装

要求：Obsidian 桌面版 ≥ 1.5.0。macOS 上完成人工验收；Windows 的键位（Ctrl 系）由自动化测试覆盖，真机验收见「验证状态」。

**方式一：手动安装**

1. 下载本仓库，构建：

   ```bash
   npm install
   npm run build
   ```

2. 复制 `main.js`、`manifest.json`、`styles.css` 到 `<你的库>/.obsidian/plugins/newmind/`；
   或直接用脚本：

   ```bash
   node tools/install-plugin.mjs "/path/to/YourVault"
   ```

3. Obsidian → 设置 → 第三方插件 → 重新加载 → 启用 **NewMind**。

升级时替换这三个文件，然后在「第三方插件」里点一次重新加载。

## 快速开始

- 点左侧 ribbon 的分叉图标，或命令面板 **NewMind: 新建逻辑图**，会创建一张带三根分支的图。
- 打开任何带 `newmind: true` frontmatter 的 `.md`，会自动进入图视图；普通笔记不受影响。
- 想看源码：命令面板 **NewMind: 以 Markdown 源码打开**；回到图视图用 **NewMind: 以逻辑图视图打开**。文件右键菜单里也有这两项。

## 快捷键

macOS 与 Windows / Linux 用同一套动作、两套键位：插件的按键表在
[`src/view/keymap.ts`](src/view/keymap.ts)，按 Obsidian 的 `Platform` 自动选表，
工具栏 tooltip 与画布 `aria-label` 上的提示也从这张表生成——显示的就是真能按出来的。

| 操作 | macOS | Windows / Linux |
| --- | --- | --- |
| 新增子主题（自动填占位文字并全选） | `Tab` | `Tab` |
| 新增同级主题（之后 / 之前） | `Enter` / `Shift+Enter` | `Enter` / `Shift+Enter` |
| 插入父主题（把选中主题包一层） | `⌘Enter`（XMind 官方无记录，自定义） | `Ctrl+Enter` |
| 编辑选中主题 | 双击，或 `Space` | 双击，或 `Space` |
| 编辑中换行 | `Shift+Enter`（软换行） | `Shift+Enter`（软换行） |
| 编辑中确认 | `Enter` | `Enter` |
| 编辑中放弃 | `Esc`（新节点保留占位文字） | `Esc`（新节点保留占位文字） |
| 删除子树 | `Delete` | `Delete` |
| 只删当前主题（子主题提升） | `Backspace` | `Backspace` |
| 折叠 / 展开 | `⌘/` | `Ctrl+/` |
| 全部折叠 / 展开 | `⇧⌘/` | `Ctrl+Shift+/` |
| 撤销 / 重做 | `⌘Z` / `⇧⌘Z` | `Ctrl+Z` / `Ctrl+Shift+Z` 或 `Ctrl+Y` |
| 备注 | `⌥⌘N`（`⇧⌘N` 被 Obsidian 的「新建笔记」占用，见下） | `Ctrl+Alt+N`（备选 `F2`） |
| 画布居中到中心主题 | `⌘R` | `Ctrl+R` |
| 放大 / 缩小 | `⌘=` / `⌘-`，或 `⌘`+滚轮 | `Ctrl+=` / `Ctrl+-`，或 `Ctrl`+滚轮 |
| 实际大小（100%，并以选中主题居中） | `⌘0` | `Ctrl+0` |
| 适应画布 | `⇧⌘0`（XMind 无官方快捷键，自定义） | `Ctrl+Shift+0` |
| 上下移动同级主题 | `⌥↑` / `⌥↓` | `Alt+↑` / `Alt+↓` |
| 在主题间移动 | 方向键 | 方向键 |
| 平移画布 | 拖拽空白处或中心主题 | 拖拽空白处或中心主题 |

- macOS 上 `Ctrl` 也可以当 `⌘` 用（老习惯），Windows / Linux 上只认 `Ctrl`；`Win` 键组合不抢，留给系统。
- Windows 上的 `Ctrl+Shift+=`（很多键盘上就是 `Ctrl++`）与 `Ctrl+Shift+-` 也能缩放，与 `Ctrl+=`、`Ctrl+-` 等价。
- 画布在**捕获阶段**处理这些组合键，所以在逻辑图视图内它们先于 Obsidian 的全局快捷键生效。

`⇧⌘N` 例外：Obsidian 自带的「新建笔记」占着这个键，而且它在更早的捕获阶段就执行完了，插件抢不回来（抢回来也会连带新建一个笔记）。所以备注改绑 `⌥⌘N`（macOS 上 ⌥N 会输入死键 `˜`，代码按 `event.code === "KeyN"` 判定，不受影响）。如果 `⌥⌘N` 也和你的其它插件冲突，用命令面板的「NewMind: 编辑选中主题的备注」，或到 **设置 → 快捷键** 给它分配任意按键。命令面板里另有「折叠 / 展开选中主题」「插入父主题」。

新建子主题时默认文字是「分支主题」，更深的层级是「子主题」，并处于全选状态——直接打字即可覆盖。提交空文本会被忽略，不会留下看不见的空框。

## 文件格式

````markdown
---
newmind: true
---

```json
{
  "version": 2,
  "root": { "id": "root", "text": "中心主题", "children": [] }
}
```
````

- 单 Sheet 只写 `root`；多 Sheet 写成 `{ "version": 2, "sheets": [...], "activeSheetId": "..." }`，不再写顶层 `root`。
- `id` 必须是全树唯一的 `^[A-Za-z0-9_-]{1,128}$`，复制节点时保留。
- `children` 顺序就是显示顺序，也是分支配色顺序。
- `note`、`collapsed` 可选；`collapsed: true` 只隐藏子节点，不删除数据。
- v2 还可选 `spans/noteSpans`（富文本分段，拼接必须等于 `text/note`）、`markers/labels/link/image/attachment/audio/equation/todo/numbering/style`，以及 sheet 级的 `relationships/boundaries/floating/theme`。
- v1 文件按 v1 严格 schema 读取；首次保存升级为 v2，写盘前把原文件逐字备份为 `<文件名>.md.bak`，备份失败则中止保存。
- 未知字段、高版本文件、重复 ID 一律拒绝渲染并保持只读。

完整规则见 [docs/file-format-v2.md](docs/file-format-v2.md)（历史 v1 规则见 [docs/file-format-v1.md](docs/file-format-v1.md)），示例见
[docs/examples/classic-dark.newmind.md](docs/examples/classic-dark.newmind.md)。

## 开发

```bash
npm test        # 纯逻辑单测 + jsdom 视图集成测试（含 obsidian 替身）
npm run smoke   # 构建 + 用 obsidian 桩加载 main.js 做冒烟检查
npm run preview # 重新生成 docs/preview/preview.png（浏览器渲染示例图）
```

- 架构：`src/model`（纯数据与命令）、`src/layout`（测量 + 递归布局）、
  `src/render`（纯数据 scene + SVG 绘制）、`src/view`（Obsidian 视图适配；
  其中 `src/view/keymap.ts` 是快捷键的唯一事实来源：同一张表既做按键匹配，也生成 tooltip 与 aria-label）。
- `tests/support/obsidian-stub.ts` + `tests/support/dom-helpers.ts` 提供 obsidian 模块替身
  和 Obsidian 的 HTMLElement 扩展，让 `NewMindView` 能在 jsdom 里跑完整的打开/编辑/保存流程。
- 视觉常量（字号、间距、配色、圆角、线宽）集中在 `src/layout/layout-chart.ts`，
  与 [docs/style-reference.png](docs/style-reference.png) 一一对应。
- 决策与探索记录在 [docs/wayfinder/MAP.md](docs/wayfinder/MAP.md)。

## 已知限制

- 当前画布支持向右/向左逻辑图、思维导图、组织结构图四种；XMind 的树状图/鱼骨图/时间轴/括号图/矩阵图等更细的结构族尚未做。备注弹窗仍是纯文本，贴纸未做。v2 数据模型、迁移、主题富文本、标记/标签/待办/编号、关系线/外框/概要/标注/浮动主题、图片/附件/音频/公式/链接、多选/拖拽/剪贴板、多 Sheet、主题骨架/字体/线宽、单主题基础样式已落地；主题字体/字号/字重、渐变与半透明、快速样式、样式复制粘贴、多选批量改样式和连接线随主题填色尚未做。
- 画布背景随主题骨架变化；尚未做跟随 Obsidian 明暗主题自动切换。
- `.xmind` 互导、Markdown/OPML 大纲互通、SVG/PNG 导出与打印已完成；Word/Excel/PPT 导出尚未实现。
- 第 5 条以后的分支配色是四色循环，不是 XMind 的完整配色表；折叠控件样式是自定义的 `+/-` 角标。
- 已在 macOS 的 Obsidian 1.12.7 与 Windows 的 Obsidian 1.15.1 上做过人工验收；Windows 键位（Ctrl 系）另由自动化测试覆盖。

## 验证状态

- `npm run build`（`tsc --noEmit --skipLibCheck` + esbuild）：通过；产物写入改成「先写临时文件再原子替换」，绕过 Windows 上安全软件对 esbuild 覆盖已有 `main.js` 的拦截；`main.js` 208.5kb
- `npm test`：16 个测试文件、257 项通过（文档模型 v2 校验 12、文件格式 12、主题骨架 5、图表命令与撤销 34、布局与场景 25、拖拽落点/预览 12、富文本 5、主题样式 16、大纲/演示 8、`.xmind` 转换 10、SVG 导出 1、jsdom 视图集成 77、插件入口 17、快捷键表 23）
  - 其中视图集成的 10 项与快捷键表的 23 项覆盖 Windows 键位：`Ctrl+/` 折叠、`Ctrl+Shift+/` 全折叠、`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`、`Ctrl+Enter`、`Ctrl+0` / `Ctrl+Shift+0`、`Ctrl+=` / `Ctrl+-`、`Ctrl+R`、`Ctrl+Alt+N` 与 `F2`、`Alt+↑` / `Alt+↓`，以及「Win 键组合不抢」「tooltip 显示 = 真实按键」
- `npm run smoke`：构建产物可加载，注册 1 个视图、32 条命令、1 个 ribbon、4 个事件
- 与参考图的 1:1 像素比对（`docs/preview/preview-1x.png`，同文案样例 `docs/examples/style-parity.newmind.md`）：
  平均绝对差 3.49/255，差值 >30 的像素占 2.77%；非背景内容框参考图 (80,44)-(1077,613)、本插件 (79,43)-(1077,612)，
  几何误差 ≤2px，残差集中在文字抗锯齿边缘
- 真实 Obsidian 交互验收：已完成（打开/二次打开自动进图视图、`⌘/` 折叠、`⌘Enter` 插入父主题、`⌥⌘N` 备注弹窗逐项确认通过）
- Windows 真机 Obsidian 1.15.1 验收（2026-12-01，1920×1032）：7 主题样例渲染、Tab 新增分支、`Ctrl+B` 加粗、多 Sheet Tab、骨架切换、四种结构、`.xmind`/PNG/SVG/OPML/Markdown 导出、多 Sheet 保存、v1 `.bak` 升级、`.xmind` 导入均通过；代表性截图见 [docs/acceptance-v2.png](docs/acceptance-v2.png)
