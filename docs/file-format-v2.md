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

| 字段 | 类型 | 说明 |
|---|---|---|
| `spans` | TextSpan[] | 富文本分段；拼接必须逐字等于 `text` |
| `noteSpans` | TextSpan[] | 备注富文本；必须与 `note` 同时存在，拼接等于 `note` |
| `markers` | string[] | 标记/贴纸/优先级 ID，非空、不重复 |
| `labels` | string[] | 标签，非空、不重复 |
| `link` | string | 超链接 URL |
| `image` | `{ src, width?, height? }` | 本地图片，`src` 为 vault 相对路径；尺寸为正数 |
| `attachment` | `{ path, name? }` | 附件路径 |
| `audio` | `{ path }` | 音频备注路径 |
| `equation` | string | LaTeX 公式源码 |
| `todo` | boolean | 待办勾选态 |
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
};
```

- `spans` 非空；每个 `text` 可空但必须有该键；`spans` 顺序拼接必须与节点 `text` 完全一致。
- 用纯文本方式改写主题或备注时，插件会丢弃对应的 `spans/noteSpans`，避免留下对不上的分段；富文本编辑面板会重新生成。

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

### Relationship / Boundary

```ts
type Relationship = {
  id: string;
  fromId: string;
  toId: string;
  text?: string;
  style?: { color?; width?; dashed?; arrowStart?; arrowEnd? };
};

type Boundary = {
  id: string;
  topicIds: string[];
  text?: string;
  style?: { color?; fill?; dashed? };
};
```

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
- 主题：`title`、`notes.plain`、`labels`、`markers`、`href`、`image.src`、`numberingPattern`、`branch: "folded"`；备注保留纯文本，富文本降级并提示。
- 子树：`children.attached` 反之；`children.callout` 存标注；`children.summary` 存概要主题，概括范围写在 `summaries[].range = "(start,end)"`，闭区间。
- 关系线：`relationships[].end1Id/end2Id` 映射 `fromId/toId`；外框按共同父主题写 `boundaries[].range`，单主题写 `master`。
- 资源：图片写 `xap:resources/<hash>`，附件写 `xap:attachments/<hash>`；导入时资源写入 `newmind-assets/<文件名>/` 并改成本地路径。
- 多 Sheet：`content.json` 是 sheet 数组；`activeSheetId` 写入 `metadata.json`，导入时命中则恢复。
- 未映射：音频、公式、字符级富文本、主题样式、自定义骨架只给 warning，不阻塞导入。

## 7. 示例

- 单 Sheet：[classic-dark.newmind.md](examples/classic-dark.newmind.md)
- 多 Sheet 与 v2 字段的测试用例见 `tests/document-v2.test.ts`。
