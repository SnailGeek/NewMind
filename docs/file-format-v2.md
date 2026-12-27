# NewMind 文件格式 v2

状态：v2 模型已实现（票 04）。v1 文件永久可读；首次保存会自动升级为 v2 并写同目录 `.bak`。
v1 规则见 [file-format-v1.md](file-format-v1.md)，此处只记录 v2 增量。

## 1. 文件边界

仍然是一张图 = 一个专用 `.md`，frontmatter 必须含布尔 `newmind: true`，正文恰好一个 ` ```json ` 块。
v2 的 JSON 顶层有两种合法形态：

```json
{ "version": 2, "root": { "...": "..." } }
```

```json
{ "version": 2, "sheets": [ ... ], "activeSheetId": "sheet_xxx" }
```

- **单 Sheet 简写**：只写 `root`，不写 `sheets`、`activeSheetId`。新建的图默认走这一形态。
- **多 Sheet 显式形态**：只写 `sheets` 与 `activeSheetId`，**禁止**再写顶层 `root`；活动 sheet 的 `root` 在内存中镜像为 `document.root`。
- 插件拥有整个专用文件；正常保存会重建 frontmatter 与 JSON 块，其他 frontmatter 键、额外段落和额外代码块不保证保留。
- 写盘前仍走 `Vault.process` 语义比较：磁盘内容在打开后被外部修改时拒绝覆盖并提示。
- 未知字段一律报错，不得忽略后覆盖。

## 2. 顶层字段

| 字段 | 类型 | 规则 |
|---|---|---|
| `version` | integer | 必填；当前只接受 `2`（`1` 读取时迁移，`3+` 拒绝） |
| `root` | Node | 单 Sheet 简写必填；多 Sheet 形态禁止出现 |
| `sheets` | Sheet[] | 多 Sheet 形态必填，非空，`id` 唯一 |
| `activeSheetId` | string | 多 Sheet 形态必填，必须命中某个 sheet；单 Sheet 形态禁止出现 |

v1 的 `{ "version": 1, "root": ... }` 读取时按 v1 严格 schema 校验，校验通过后整体迁移为 v2 单 Sheet 文档；
不通过则按损坏文件拒绝，绝不重写。第一次真正保存 v2 前，插件把原始 v1 文件逐字备份到 `<文件名>.md.bak`；
备份失败则中止保存并提示。

## 3. Sheet

```ts
type Sheet = {
  id: string;          // ^[A-Za-z0-9_-]{1,128}$，文件内唯一
  title: string;       // 非空
  root: Node;
  relationships?: Relationship[];
  boundaries?: Boundary[];
  floating?: Node[];   // 浮动主题，每个根必须有 position
  theme?: ThemeSettings;
};
```

- `relationships` 与 `boundaries` 的 `id` 在同一个 sheet 内共享唯一命名空间。
- 关系线两端必须指向本 sheet 内存在的节点，且不能是同一个节点；外框 `topicIds` 必须非空、不重复、全部存在。
- 浮动主题的根节点必须有 `position`；普通树内节点不允许 `position`（位置由布局计算）。

## 4. Node 增量

v1 的 `id/text/children/note/collapsed` 规则不变，新增以下可选字段：

（`collapsed` 仍是唯一的折叠真源：画布与右侧大纲面板共同读取/写入它，大纲不另存私有折叠状态。）

| 字段 | 类型 | 说明 |
|---|---|---|
| `spans` | TextSpan[] | 富文本分段；拼接必须逐字等于 `text` |
| `noteSpans` | TextSpan[] | 备注行内富文本兼容分段；必须与 `note` 同时存在，拼接等于 `note`；原生备注以 `note` 的 Markdown 原文为准 |
| `markers` | string[] | 标记/贴纸/优先级 ID，非空、不重复 |
| `labels` | string[] | 标签，非空、不重复 |
| `link` | string | 超链接 URL |
| `image` | `{ src, width?, height? }` | 本地图片，`src` 为 vault 相对路径；尺寸为正数 |
| `attachment` | `{ path, name? }` | 附件路径 |
| `audio` | `{ path }` | 音频备注路径 |
| `equation` | string | LaTeX 公式源码 |
| `todo` | boolean | 待办勾选态；`false`（未勾选）与缺省（无待办）都会持久化并参与待办筛选 |
| `numbering` | `{ pattern, tiered?, startAt? }` | `pattern` 为 `arabic/alpha/roman/none`；`startAt` 为正整数 |
| `style` | TopicStyle | 主题级样式，见下 |
| `position` | `{ x, y }` | 仅浮动主题根节点 |

### TextSpan

```ts
type TextSpan = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number | string;
};
```

- `spans` 非空；每个 `text` 可空但必须有该键；`spans` 顺序拼接必须与节点 `text` 完全一致。
- 改写主题时，插件会丢弃对应的 `spans`；备注弹窗以 Markdown 编辑并保存时丢弃 `noteSpans`（打开旧的 `noteSpans` 备注时先折叠为行内 HTML Markdown 源，避免样式静默丢失）；富文本编辑面板会重新生成主题 `spans`。
- 字体样式优先级：片段 `spans` 的显式值 > 主题 `style` 的显式值 > 层级默认与全局主题。`fontWeight` 接受 100–900 的整百数值或 `normal/medium/semibold/bold` 等名称，渲染时归一为数值；片段粗体至少达到 700 且不会比所在主题更细。`fontSize` 为 6–240 px；`fontFamily` 去首尾空白后非空、最长 160 字符且不含控制字符；颜色与高亮只接受 `#RRGGBB`（大小写不敏感）。越界或非法值在渲染时回退到继承值，不影响其它字段。

### 备注（Markdown）

- 原生备注以节点的 `note` 字符串为唯一真源，内容是 Markdown 原文（列表、代码块、粗斜体、`[链接](url)`、`[[双链]]`、`![[嵌入]]` 等）；没有新增字段，v2 文件结构不变。
- 备注弹窗左侧编辑 Markdown 原文，右侧调用 Obsidian 的 `MarkdownRenderer.render(app, markdown, el, sourcePath, component)` 实时预览；`sourcePath` 为当前图文件路径。输入后 150ms 防抖，渲染串行且最新输入优先；每轮渲染使用新 Component 并在替换前卸载上一轮，弹窗关闭时卸载当前 Component（Modal 不是 Component）。
- 备注总览用同一渲染器逐条预览；点主题标题或行内非链接区域跳回画布对应主题，点渲染出的 `.internal-link` 经 `workspace.openLinkText(href, sourcePath, Keymap.isModEvent(event))` 打开（修饰键沿用 Obsidian 语义），不关闭总览；链接监听通过 Component 注册，随弹窗关闭卸载。
- `noteSpans` 只用于 P1-3 XMind 行内富文本的兼容往返：渲染/编辑前由 `noteMarkdownSource` 折叠为行内 HTML Markdown（`<strong>`/`<em>`/`<u>`/`<s>`/`<span style>`，文字做 HTML 转义、Markdown 标点编码为字符实体（如 `[[`、`*`、`` ` ``）以保持 XMind 纯文本的字面语义，换行转 `<br>`），保存后用该 Markdown 写回 `note` 并丢弃 `noteSpans`；分段拼接与 `note` 不一致时回退 `note` 原文。

### TopicStyle

```ts
type TopicStyle = {
  fill?: string;
  textColor?: string;
  borderColor?: string;
  borderWidth?: number;
  shape?: "rounded" | "rect" | "ellipse";
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number | string;
  align?: "left" | "center" | "right";
};
```

- `fontFamily` / `fontSize` / `fontWeight` 是主题级显式覆盖：`fontSize` 是绝对 px，不乘全局主题字号缩放；未覆盖时按深度默认（中心 56 / 分支 36 / 子主题 28，随全局中心字号缩放）。行高随显式字号等比缩放。

### Relationship / Boundary

```ts
type Relationship = {
  id: string;
  fromId: string;
  toId: string;
  text?: string;
  style?: {
    color?: string;
    width?: number;
    dashed?: boolean;
    linePattern?: "solid" | "dashed" | "dotted" | "dash-dot";
    arrowStart?: boolean;
    arrowEnd?: boolean;
    textColor?: string;
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number | string;
  };
};

type Boundary = {
  id: string;
  topicIds: string[];
  text?: string;
  style?: {
    color?: string;
    fill?: string;
    width?: number;
    dashed?: boolean;
    linePattern?: "solid" | "dashed" | "dotted" | "dash-dot";
    textColor?: string;
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number | string;
  };
};

type SummaryStyle = {
  color?: string;
  fill?: string;
  width?: number;
  dashed?: boolean;
  linePattern?: "solid" | "dashed" | "dotted" | "dash-dot";
  textColor?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number | string;
};
```

- 关系线与外框的 `dashed` 保留为旧文件兼容字段；新写入优先使用 `linePattern`（`solid/dashed/dotted/dash-dot`），两者同时存在时 `linePattern` 生效。
- 关系线/外框/概要与标注的文字样式沿用主题字体约定：`fontFamily` / `fontSize` / `fontWeight` 与 `#RRGGBB` 颜色；非法值渲染时回退，XMind 互导时按对象告警并保留其余字段。
- 概要 `TopicSummary` 新增可选 `style: SummaryStyle`；标注复用 `Node.style`（TopicStyle）。

### ThemeSettings

```ts
type ThemeSettings = {
  skeleton?: string;
  background?: string;
  branchPalette?: string[];
  fontFamily?: string;
  fontSize?: number;
  lineWidth?: number;
  lineTaper?: boolean;
};
```

## 5. 序列化与派生数据

- 规范写入器永远写 `version: 2`；单 Sheet 写 `{version, root}`，多 Sheet 写 `{version, sheets, activeSheetId}`。
- JSON 两个空格缩进，文件末尾一个 LF；固定键顺序，不直接 dump 运行时对象。
- 坐标、颜色、选中/hover/编辑态、撤销栈、缩放、平移不持久化（浮动主题的 `position` 例外）。
- 节点 ID、sheet ID、关系线/外框 ID 都是不透明标识；移动、改文字、撤销重做都不改变它们。

## 6. `.xmind` 映射

导入/导出走 `src/model/xmind.ts`，`.xmind` 是 zip，必需 `content.json`、`metadata.json`、`manifest.json`。

- 结构：`logic-right`/`logic-left`/`mindmap`/`org-down` 对应 `org.xmind.ui.logic.right`、`org.xmind.ui.logic.left`、`org.xmind.ui.map.clockwise`、`org.xmind.ui.org.down`。
- 主题：`title`、`notes.plain`、`labels`、`markers`、`href`、`image.src`、`numberingPattern`、`branch: "folded"`；备注按下方「备注」条处理。
- 样式：`style.properties` 的 `svg:fill`、`fo:color`、`border-line-color`、`border-line-width`、`shape-class`、`fo:text-align` 与六项主题样式互导；`fo:font-family`、`fo:font-size`（XMind pt 与 px 按 1pt = 4/3px 换算）、`fo:font-weight` 与主题级字体互导。`inherited` 与 XMind 默认字体别名 `NeverMind` 视为继承，不写成显式覆盖。
- 富文本：`attributedTitle[]` 的 `fo:font-weight`、`fo:font-style`、`fo:text-decoration`、`fo:color`、`fo:background-color`、`fo:font-size`、`fo:font-family` 映射到 `spans`，`fo:text-align` 采纳为主题的显式对齐；不支持或无法由 NewMind 表达的属性按字段降级并给出可读警告，分段拼接不等于标题时保留标题纯文本。
- 子树：`children.attached` 反之；`children.callout` 存标注；`children.summary` 存概要主题，概括范围写在 `summaries[].range = "(start,end)"`，闭区间。
- 关系线与外框：`line-color`/`line-width`/`line-pattern` 映射颜色、线宽、线型，`arrow-begin-class`/`arrow-end-class` 映射箭头显隐，`fo:color` 与 `fo:font-*` 映射文字颜色与字体；`attributedTitle` 仍按富文本策略处理。外框 `svg:fill` 映射填充色；外框与概要的 `line-color`/`svg:fill`/`line-width`/`line-pattern`/文字样式分别映射到 `BoundaryStyle` 与概要主题的 `SummaryStyle`。单主题外框写 `master`，共同父主题的子主题范围写 `(start,end)`（闭开区间）。
- 标注：`children.callout` 继续作为带 `TopicStyle` 与 `attributedTitle` 的标注主题导出/导入；样式降级按「标注」对象分组提示。
- 概要范围：`summaries[].range = "(start,end)"` 为闭开区间；NewMind 内部 `startIndex/endIndex` 为闭区间，导出时 end + 1，导入时减 1（兼容旧版 `(start,end)` 闭区间导出）。
- 备注：原生 Markdown 原文写入 `notes.plain`；`noteSpans` 额外生成 `notes.realHTML`（粗体/斜体/下划线/删除线/颜色/高亮/字号/字重/字体），导入时恢复 `noteSpans`。XMind 富文本备注中的列表、链接、标题、引用、代码块等结构转为 Markdown 原文，导入后即为原生备注；图片/嵌入内容与无法用 Markdown 保留的行内样式降级并给出原因，保留文字与可识别结构。仅含行内样式的 XMind 富文本备注导入为 `note` 纯文字 + `noteSpans`。纯 Markdown 备注（含由旧 `noteSpans` 折叠而来、已无分段数据的备注）导出时按原文写入 `notes.plain`，并用「Markdown 备注未转换为 XMind 富文本，已按纯文本写入」提示，不静默丢结构。
- 降级警告：主题/标注样式沿用 `主题样式降级` / `标注样式降级` 分组；关系线、外框、概要、备注统一输出 `导入对象降级｜<对象><示例>：<原因>；已保留：<内容>` 或 `导出对象降级｜…`，完整列表进入互导结果对话框，不截断。
- 资源：图片写 `xap:resources/<hash>`，附件写 `xap:attachments/<hash>`；导入时资源写入 `newmind-assets/<文件名>/` 并改成本地路径。
- 多 Sheet：`content.json` 是 sheet 数组；`activeSheetId` 写入 `metadata.json`，导入时命中则恢复。
- 未映射：音频、公式、整主题斜体/文字装饰、渐变/纹理/半透明与未支持的形状、自定义骨架只给 warning，不阻塞导入。

## 7. 示例

- 单 Sheet：[classic-dark.newmind.md](examples/classic-dark.newmind.md)
- 多 Sheet 与 v2 字段的测试用例见 `tests/document-v2.test.ts`。
