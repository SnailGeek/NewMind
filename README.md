# NewMind

在 Obsidian 里画 **XMind 逻辑图（向右）** 的插件：一张图 = 一个专用 `.md` 文件，深色画布、四条经典分支配色、可编辑、可折叠、支持备注与撤销重做。

![NewMind 渲染示例](docs/preview/preview.png)

## 安装

要求：Obsidian 桌面版（macOS 优先验证），最低版本 1.5.0。

1. 构建（或在 release 里取 `main.js` / `manifest.json` / `styles.css`）：

   ```bash
   npm install
   npm run build
   ```

2. 安装到你的库：

   ```bash
   node tools/install-plugin.mjs "/path/to/YourVault"
   ```

   也可以手动把 `main.js`、`manifest.json`、`styles.css` 复制到
   `<Vault>/.obsidian/plugins/newmind/`。

3. Obsidian → 设置 → 第三方插件 → 重新加载 → 启用 **NewMind**。

## 用法

- 命令面板：**NewMind: 新建逻辑图**，或点左侧 ribbon 的分叉图标；另有**编辑选中主题的备注**、**折叠 / 展开选中主题**、**插入父主题**三条画布命令。
- 打开任何带 `newmind: true` frontmatter 的 `.md` 文件会自动进入图视图；普通 Markdown 不受影响。
- 需要看源码：命令面板 **NewMind: 以 Markdown 源码打开**；回到图视图用 **NewMind: 以逻辑图视图打开**。
- 文件右键菜单里也有这两项。

### 快捷键（v1，对齐 XMind for Mac）

| 操作 | 快捷键 |
| --- | --- |
| 新增子主题（自动填占位文字并全选） | `Tab` |
| 新增同级主题（之后 / 之前） | `Enter` / `Shift+Enter` |
| 插入父主题（把选中主题包一层） | `⌘Enter`（XMind 官方无记录，自定义） |
| 编辑选中主题 | 双击，或 `Space` |
| 编辑中换行 | `Shift+Enter`（软换行） |
| 编辑中确认 | `Enter` |
| 编辑中放弃 | `Esc`（新节点保留占位文字） |
| 删除子树 | `Delete` |
| 只删当前主题（子主题提升） | `Backspace` |
| 折叠 / 展开 | `⌘/`（`Ctrl+/`） |
| 全部折叠 / 展开 | `⇧⌘/` |
| 撤销 / 重做 | `⌘Z` / `⇧⌘Z` |
| 备注 | `⌥⌘N`（`⇧⌘N` 被 Obsidian 的「新建笔记」占用，见下） |
| 画布居中到中心主题 | `⌘R` |
| 放大 / 缩小 | `⌘=` / `⌘-`，或 `⌘`+滚轮 |
| 实际大小（100%，并以选中主题居中） | `⌘0` |
| 适应画布 | `⇧⌘0`（XMind 无官方快捷键，自定义） |
| 上下移动同级主题 | `⌥↑` / `⌥↓` |
| 在主题间移动 | 方向键 |
| 平移画布 | 拖拽空白处 |

Windows / Linux 上把 `⌘` 换成 `Ctrl`。

画布在**捕获阶段**处理 `⌘/`、`⇧⌘/`、`⌘Enter`、缩放与撤销等组合键，所以在逻辑图视图内它们先于 Obsidian 的全局快捷键生效。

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
- `children` 顺序就是显示顺序，也是分支配色顺序（第 1 条浅灰、第 2 红、第 3 黄、第 4 蓝，之后循环）。
- `note`、`collapsed` 可选；`collapsed: true` 只隐藏子节点，不删除数据。
- 未知字段、高版本文件、重复 ID 一律拒绝渲染并保持只读，绝不静默丢数据。

完整规则见 [docs/file-format-v1.md](docs/file-format-v1.md)，示例见
[docs/examples/classic-dark.newmind.md](docs/examples/classic-dark.newmind.md)。

## 开发

```bash
npm test        # 纯逻辑单测 + jsdom 视图集成测试（含 obsidian 替身）
npm run smoke   # 构建 + 用 obsidian 桩加载 main.js 做冒烟检查
npm run preview # 重新生成 docs/preview/preview.png（浏览器渲染示例图）
```

- 架构：`src/model`（纯数据与命令）、`src/layout`（测量 + 递归布局）、
  `src/render`（纯数据 scene + SVG 绘制）、`src/view`（Obsidian 视图适配）。
- `tests/support/obsidian-stub.ts` + `tests/support/dom-helpers.ts` 提供 obsidian 模块替身
  和 Obsidian 的 HTMLElement 扩展，让 `NewMindView` 能在 jsdom 里跑完整的打开/编辑/保存流程。
- 视觉常量（字号、间距、配色、圆角、线宽）集中在 `src/layout/layout-chart.ts`，
  与 [docs/style-reference.png](docs/style-reference.png) 一一对应。
- 决策与探索记录在 [docs/wayfinder/MAP.md](docs/wayfinder/MAP.md)。

## v1 已知限制

- 仅向右逻辑图；不做拖拽换位、多选、富文本。
- 固定深色画布，不跟随 Obsidian 明暗主题。
- 不导入/导出 `.xmind`，不同步 Markdown 大纲。
- 第 5 条以后的分支配色是四色循环，不是 XMind 的完整配色表。
- 尚未在真实 Obsidian 中做人工交互验收（自动验证见下）。

## 验证状态

- `npx tsc --noEmit`：通过
- `npm test`：77 项通过（文档模型 10、文件格式 11、布局与场景 9、jsdom 视图集成 30、插件入口 17）
- `npm run smoke`：构建产物可加载，注册 1 个视图、6 条命令、1 个 ribbon、2 个事件
- 与参考图的 1:1 像素比对（`docs/preview/preview-1x.png`，同文案样例 `docs/examples/style-parity.newmind.md`）：
  平均绝对差 3.49/255，差值 >30 的像素占 2.77%；非背景内容框参考图 (80,44)-(1077,613)、本插件 (79,43)-(1077,612)，
  几何误差 ≤2px，残差集中在文字抗锯齿边缘
- 真实 Obsidian 交互验收：已完成（打开/二次打开自动进图视图、`⌘/` 折叠、`⌘Enter` 插入父主题、`⌥⌘N` 备注弹窗，用户逐项确认通过）
