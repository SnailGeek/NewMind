# NewMind

在 Obsidian 里画 **XMind 风格逻辑图（向右）** 的插件：一张图 = 一个专用 `.md` 文件。
深色画布、经典四色分支、`Tab` / `Enter` 直接长结构、折叠、备注、100 步撤销，数据仍是纯文本 Markdown。

![NewMind 渲染示例](docs/preview/preview-1x.png)

上图是 [`docs/examples/style-parity.newmind.md`](docs/examples/style-parity.newmind.md) 在插件里的实际渲染（与 XMind 截图 [`docs/style-reference.png`](docs/style-reference.png) 同尺寸 1:1 取景）：平均绝对差 3.49/255，差值 >30 的像素占 2.77%，内容框几何误差 ≤2px，残差集中在文字抗锯齿边缘。

## v1 支持的功能

**结构**
- 向右逻辑图：中心主题 → 分支主题 → 子主题，层级不限。
- 第 1–4 条分支依次为浅灰 `#F2F2F2`、红 `#F22916`、黄 `#F2B804`、蓝 `#233ED9`，颜色由分支顺序自动派生，第 5 条起循环。
- 中心主题 56px、分支 36px、子主题 28px；圆角 16px、连线 4px，父主题在子块中垂直居中。

**编辑**
- `Tab` 加子主题、`Enter` 加同级、`Shift+Enter` 插父主题，新节点自动填占位文字并全选，直接打字覆盖。
- 双击或 `Space` 进入编辑，支持软换行（`Shift+Enter`），中文输入法组合期间不会误提交。
- `Delete` 删子树、`Backspace` 只删当前主题（子主题提升）、`⌥↑/⌥↓` 调序。
- 方向键在主题间移动，单选。

**视图**
- `⌘/` 折叠、`⇧⌘/` 全部折叠，折叠只隐藏不删数据。
- 拖拽平移、`⌘`+滚轮缩放、`⌘=`/`⌘-` 缩放、`⌘0` 实际大小、`⇧⌘0` 适应画布、`⌘R` 居中。
- 固定深色画布（`#0D0D0D`），与 XMind 经典深色样式对齐。

**数据**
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
| 平移画布 | 拖拽空白处 | 拖拽空白处 |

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
  "version": 1,
  "root": { "id": "root", "text": "中心主题", "children": [] }
}
```
````

- `id` 必须是全树唯一的 `^[A-Za-z0-9_-]{1,128}$`，复制节点时保留。
- `children` 顺序就是显示顺序，也是分支配色顺序。
- `note`、`collapsed` 可选；`collapsed: true` 只隐藏子节点，不删除数据。
- 未知字段、高版本文件、重复 ID 一律拒绝渲染并保持只读。

完整规则见 [docs/file-format-v1.md](docs/file-format-v1.md)，示例见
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

## v1 已知限制

- 仅向右逻辑图；不做拖拽换位、多选、富文本。
- 固定深色画布，不跟随 Obsidian 明暗主题。
- 不导入/导出 `.xmind`，不同步 Markdown 大纲。
- 第 5 条以后的分支配色是四色循环，不是 XMind 的完整配色表；折叠控件样式是自定义的 `+/-` 角标。
- 仅在 macOS 的 Obsidian 1.12.7 上做过完整人工验收；Windows 键位（Ctrl 系）由自动化测试覆盖，尚未在 Windows 真机 Obsidian 上逐条点过。

## 验证状态

- `npm run build`（`tsc --noEmit` + esbuild）：通过；产物写入改成「先写临时文件再原子替换」，绕过 Windows 上安全软件对 esbuild 覆盖已有 `main.js` 的拦截
- `npm test`：110 项通过（文档模型 10、文件格式 11、布局与场景 9、jsdom 视图集成 40、插件入口 17、快捷键表 23）
  - 其中视图集成的 10 项与快捷键表的 23 项覆盖 Windows 键位：`Ctrl+/` 折叠、`Ctrl+Shift+/` 全折叠、`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`、`Ctrl+Enter`、`Ctrl+0` / `Ctrl+Shift+0`、`Ctrl+=` / `Ctrl+-`、`Ctrl+R`、`Ctrl+Alt+N` 与 `F2`、`Alt+↑` / `Alt+↓`，以及「Win 键组合不抢」「tooltip 显示 = 真实按键」
- `npm run smoke`：构建产物可加载，注册 1 个视图、6 条命令、1 个 ribbon、4 个事件
- 与参考图的 1:1 像素比对（`docs/preview/preview-1x.png`，同文案样例 `docs/examples/style-parity.newmind.md`）：
  平均绝对差 3.49/255，差值 >30 的像素占 2.77%；非背景内容框参考图 (80,44)-(1077,613)、本插件 (79,43)-(1077,612)，
  几何误差 ≤2px，残差集中在文字抗锯齿边缘
- 真实 Obsidian 交互验收：已完成（打开/二次打开自动进图视图、`⌘/` 折叠、`⌘Enter` 插入父主题、`⌥⌘N` 备注弹窗逐项确认通过）
