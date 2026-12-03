# XMind 26（Xmind 26.5.1107）文件格式与桌面版快捷键

> 调研日期：2026-12-01。调研机：Windows 11 + 本机安装的 Xmind 26.5.1107（安装目录 `G:\program\Xmind`）。
> 安装包指纹（`resources/app.asar` 内 `package.json`）：`version = 26.05.01107`、`buildVersion = 26.05.01107`、`buildNumber = 202609082009`、`commitHash = 36815afbc11fb7f79bedf39059bdcd6a4b035077`、`releaseType = vana_win32`。
>
> **证据等级**（全文每条结论后标注）：
> - **[官方文档]** —— xmind.com 官方用户指南 / 官方速查图。**注意：本次直接抓取官方页面正文失败**（见 §B.1），凡标注此项且带「转引」二字的，内容转引自仓库既有文件 `docs/research/xmind-macos-hotkeys.md`。
> - **[安装包]** —— 从 `app.asar` 解出的实际代码/常量（Electron renderer，webpack 产物），逐字引用。
> - **[样本]** —— 对官方内置模板 `.xmind` 与本机用户文档缓存文件的实测（zip 列表、JSON 结构）。
> - **[未证实]** —— 本机无法取证、或只能从代码推断而未见真实样本的字段/行为。
>
> 本次**没有** XMind 官方 schema 文件：`app.asar` 内不含 JSON Schema / `.d.ts` 类型定义（全量搜索 `schema` 无相关命中，只有 `node_modules/native-keymap` 等噪音）；官方站点亦未检索到公开的格式 schema（受 §B.1 的抓取限制所困，此点标 [未证实]）。字段清单因此完全由「序列化器代码 + 真实文件」双向印证得出。

---

## 0. 结论速览

1. `.xmind` 本体就是一个 **普通 zip**，现代版本只认三个 JSON 条目：`content.json`（全部内容）、`metadata.json`（文档元信息）、`manifest.json`（条目清单/加密参数），加可选的 `resources/*` 与 `Thumbnails/thumbnail.png`；另有一个 `content.xml`，**它是给旧版读取器的警告桩，不含真实数据**。[安装包]+[样本]
2. `content.json` 的根是 **sheet 数组**，不是 `{sheets:[...]}`；整个文件是**单行 minified JSON**（实测 0 个换行）。sheet → `rootTopic` → `children.{attached,detached,summary,callout}` 四类子节点递归，其余元素（关系线/边界/概要/浮动主题/画布区）都挂在 sheet 或 topic 的对应键上。[安装包]+[样本]
3. XMind 26 运行时的 `dataStructureVersion` 是 **`"3"`**（模块内 `const n="3"`）；26 时代内置模板里仍可见 `"2"`（模板作者版本较早），25.04 保存的文件也是 `"2"`。读取端对 2/3 都兼容。[安装包]+[样本]
4. 图片/贴纸/公式渲染图/音频统一走 `xap:resources/<64位十六进制>.<ext>`，实体文件放在 zip 的 `resources/` 下；附件走 `xap:attachments/...`；**这些 URL 全部记在 topic 的 `href` 字段上**，不是各自独立的 JSON 键。[安装包]
5. 快捷键：安装包内命令表共 **110 条注册项 / 105 个不同 `commandId`**，其中 7 条带 macOS `darwin` 覆盖、6 条同命令有双键位（`Delete`+`Backspace`、`Tab`+`Insert`、`Space`+`F2` 等）。它同时是官方默认键位与「Key Assist（快捷键面板）」的数据源。与官方速查图相比有硬冲突（关系线、概要、全部折叠），见 §B.4。[安装包]+[官方文档·转引]

---

# A. `.xmind` 文件格式

## A.1 容器：zip 条目

现代 `.xmind`（XMind 2020 / Zen / 2021+ / 26 同代）的条目集合：

| 条目 | 必需 | 内容 | 证据 |
|---|---|---|---|
| `content.json` | ✅ | 全部图内容：sheet 数组（见 §A.3） | [安装包] [样本] 全部实测文件都有 |
| `metadata.json` | ✅ | 文档元信息：`dataStructureVersion`、`creator`、`layoutEngineVersion`、`activeSheetId` | [安装包] [样本] |
| `manifest.json` | ✅ | `{"file-entries":{...}}`，列出归档内文件（可带逐条加密参数） | [安装包] [样本] |
| `Thumbnails/thumbnail.png` | 可选（建议保留） | 文件缩略图，供打开对话框/预览使用 | [样本] 所有官方模板与用户文件都带；缺省是否可用 [未证实] |
| `resources/<hash>.<ext>` | 按需 | 图片、贴纸、公式 SVG、音频等二进制资源 | [样本] [安装包] |
| `attachments/...` | 按需 | 附件。旧读取路径为 `attachments/<id>.bin`；现代 URL 前缀为 `xap:attachments/...` | [安装包]（旧包分支） |
| `content.xml` | 现代文件**为桩** | 旧版（XMind 8 / ODF 系）兼容件，正文只有一段「请勿修改保存」的警告 | [安装包] [样本] |
| `cache.json` | 可选 | 布局/渲染缓存 | [安装包] 常量表里有该名字，实测样本未出现，内容结构 [未证实] |

旧格式常量（同一处代码里保留，仅供兼容读取）：`META-INF/manifest.xml`、`content.xml`、`styles.xml`、`comments.xml`、`markers/markerSheet.xml`、`meta.xml`、`map.json`。[安装包]

### zip 写入参数（实测）

- 官方模板与用户文件全部条目 **`compress_type = 0`（STORED，未压缩）**，`compress_size == file_size`。[样本]
- 含目录条目：`resources/`、`Thumbnails/`（`external_attr = 16`，即 unix 目录位）。[样本]
- 写入端用 **JSZip 3.5.0**：`prepareToBuild([metadata, contentFallback, content])` → `updateMeta()` → `updateManifest(files)` → `zip.file(path, blob)` → `zip.generateAsync({type:"arraybuffer"})`；另一处流式 writer 允许 `compression:"DEFLATE"`。故「保存出 STORED」是 JSZip 默认压缩策略所致，**读取端两种都能读**。[安装包]
- 时间戳统一（模板内全部条目同一 `date_time`）。[样本]

## A.2 `manifest.json`

最小形态（实测 `basic/mind_map.xmind`，85 字节）：

```json
{"file-entries":{"content.json":{},"metadata.json":{},"Thumbnails/thumbnail.png":{}}}
```

带资源时逐个列出（实测 `The_Use_of_Mind_Mapping.xmind`，589 字节）：

```json
{"file-entries":{
  "content.json":{},
  "metadata.json":{},
  "resources/00e52d04…108c.svg":{},
  "…（每个 resources/* 一项）",
  "Thumbnails/thumbnail.png":{}
}}
```

带密码时，`file-entries.<path>` 里追加 `encryption-data` 对象（字段名逐字来自常量表与序列化器）：

| 键 | 含义 |
|---|---|
| `checksum` / `checksum-type` | 校验和及其类型（常量存在，序列化器未直接写） |
| `iteration-count` | KDF 迭代次数（`keyDerivationIterationCount`） |
| `algorithm-name` | 加密算法名（`keyDerivationAlgorithm`） |
| `key-derivation-name` | KDF 名（`cipherAlgorithm`） |
| `salt` / `iv` | 盐与初始向量 |
| `size` | 明文长度（`keyDerivationSize`） |

顶层还可带 `password-hint`（`e.passwordHint && (t["password-hint"] = …)`）。加密是**逐 zip 条目**进行的：`save()` 里对每个 `path` 调 `Pe.H(path, TextEncoder().encode(text).buffer, {password})` 再写盘，`metadata.json` 也不例外——因此**加密文件连 metadata 都是密文**。[安装包]

## A.3 `metadata.json`

实测三种真实取值：

| 文件 | metadata.json |
|---|---|
| 26 模板 `basic/mind_map.xmind`（模板作者 26.01.03145） | `{"dataStructureVersion":"2","creator":{"name":"Vana","version":"26.01.03145"},"layoutEngineVersion":"4"}` |
| 26 旧模板 `mas-demo/The_Use_of_Mind_Mapping.xmind`（Vana 11.1） | `{"creator":{"name":"Vana","version":"11.1.0.202109232210"},"activeSheetId":"5da9e845aedba98173bdb9fadb"}` |
| 本机用户文件（Vana 25.04.03523，1160 个主题） | `{"dataStructureVersion":"2","creator":{"name":"Vana","version":"25.04.03523"},"activeSheetId":"7061f973-a0fb-4809-a739-08add186a133","layoutEngineVersion":"3"}` |

字段来源（序列化器 `f()` 把扁平 key 按 `/` 拆成嵌套，metadataKeys 常量逐字）：

| JSON 路径 | 来源常量 | 说明 |
|---|---|---|
| `dataStructureVersion` | `DataStructureVersion` | 26 运行时写 **`"3"`**；样本中见 `"2"` |
| `creator.name` | `CreatorName` | 恒为 `"Vana"`（XMind 内部代号） |
| `creator.version` | `CreatorVersion` | `app.getVersion()`，即 26.05.01107 |
| `layoutEngineVersion` | `LayoutEngineVersion` | `viewerKit.DocumentLayoutEngineVersion`，26 模板见 `"4"`（常量取值 [未证实]） |
| `activeSheetId` | `ActiveSheetId` | 上次激活的 sheet id，可为空 |

保存流程：`withArchiveMetadata(document, {creatorName:"Vana", creatorVersion: app.getVersion(), layoutEngineVersion: viewerKit.DocumentLayoutEngineVersion})`，随后对 `metadata.json` 单独回写文档自身的 `dataStructureVersion`（`if (path==="metadata.json" && n) …`）。即：**creator/layoutEngine 由当前 App 覆盖，dataStructureVersion 保留文档原值**。[安装包]

## A.4 `content.xml`：现代文件里的「警告桩」

现代 `.xmind` 里的 `content.xml` 是 26 模板 4309 字节 / 用户文件 3845 字节的 XML，根元素仍是：

```xml
<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0" xmlns:fo="http://www.w3.org/1999/XSL/Format"
  xmlns:svg="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml"
  xmlns:xlink="http://www.w3.org/1999/xlink" modified-by="bruce" timestamp="1503058545540" version="2.0">
```

但正文只有警告，例如（逐字）：

- `This file can not be opened normally, please do not modify and save, otherwise the contents will be permanently lost！`
- `该文件无法正常打开，请勿修改并保存，否则文件内容将会永久性丢失！`
- `You can try using XMind 8 Update 3 or later version to open`

**结论：不要解析 `content.xml` 取数据；它只是让 XMind 8 等旧读取器给出提示而非报错。** 写入端对应 `prepareToBuild([metadata, contentFallback, content])` 中的 `contentFallback`。[安装包]+[样本]

## A.5 `content.json` 顶层结构

根 = **sheet 数组**（空文档时为 `[]`，与 `u()` 里 `if(!e.sheets.length) return {content:[], metadata:{}, resources:[]}` 对应）。单行 minified，无尾随换行。

```json
[
  {
    "id": "<uuid>",
    "revisionId": "<uuid>",
    "class": "sheet",
    "title": "Sheet 1",
    "rootTopic": { … §A.6 … },
    "relationships": [ … ],
    "theme": { … },
    "extensions": [ … ],
    "topicPositioning": "fixed",
    "topicOverlapping": "overlap",
    "labelSortOrder": "auto",
    "legend": {"visibility": "hidden", "position": {"x": 0, "y": 0}},
    "zones": [ … ],
    "customMarkerGroups": [ … ],
    "style": {"id": "<uuid>", "properties": { … }}
  }
]
```

## A.6 sheet 字段表

序列化器 `h(sheet)` 明确写入的键（顺序即下表）：

| 字段 | 类型/取值 | 说明 |
|---|---|---|
| `id` | uuid | 画布 id |
| `revisionId` | uuid | 修订 id（乐观并发用，读时可缺） |
| `class` | `"sheet"` | 固定 |
| `title` | string | 画布名（多画布时显示为底部标签） |
| `rootTopic` | object | 中心主题，见 §A.7 |
| `relationships` | array | 关系线，见 §A.10 |
| `topicOverlapping` | `"overlap"`（实测全部取此值） | 主题重叠策略，其他取值 [未证实] |
| `topicPositioning` | `"fixed"` / `"free"` | 浮动主题是否固定位置（`free` = 可自由拖动） |
| `floatingTopicAutoColor` / `relationshipAutoColor` | bool | 浮动主题/关系线自动配色 |
| `rootTopicZIndex` / `arrangeableLayerOrder` | number / string | 层级顺序 |
| `floatingTopicFlexible` | bool | 仅当内部 `floatingTopicFlexibility === "flexible"` 时写 |
| `compactLayoutModeLevel` | `"Second"` / `"Third"` | 紧凑布局层级 |
| `topicNotesDisplay` | `"block"`/`"icon"` | 备注显示方式 |
| `topicTasksDisplay` / `topicTasksCreatorVisibility` | string | 任务显示；`nonWorkingDaysSkipping` 为甘特工作日设置 |
| `labelSortOrder` | `"auto"` | 标签排序 |
| `legend` | `{visibility, position:{x,y}, markers}` | 图例（标记说明区） |
| `zones` | array | 画布区（Zone）：`{id, class, title, attributedTitle, position, size, style, items, folded, lockRatio, autoFitContent}` |
| `customMarkerGroups` | array | 自定义标记组：`[{id, markers:[{id, name, resource}]}]` |
| `extensions` | array | `[{provider, content, resourceRefs}]`，provider 见 §A.12 |
| `style` | `{id, properties}` | 画布级样式（背景等） |
| `theme` | object | 主题，见 §A.13 |
| `skeletonThemeId` / `colorThemeId` | string | 挂在 theme 对象**内部末尾**（`"8f137afe-…"`、`"Dawn-#ffffff-MULTI_LINE_COLORS"`） |

## A.7 topic 字段表（含 rootTopic）

序列化器 `p(topic)` 的解构参数（逐字）：

```
{id, classes, title, titleUnedited, attributedTitle, notes, notesDisplay, labels,
 imageSource, imageWidth, imageHeight, imagePlacement, imageLockRatio,
 imageBorderLineColor, imageBorderLineWidth, imageShadowVisible, imageOpacity,
 imageIsMathJaxImage, href, position, children, detachedChildren, summaries,
 boundaries, callout, markers, branchState, structureClass, customWidth,
 numberingPattern, numberingTiered, numberingFixedIndex}
```

对应 JSON：

| 字段 | 类型 | 说明 / 真实样例 |
|---|---|---|
| `id` | uuid | 主题 id（关系线/概要靠它引用） |
| `class` | `"topic"` | root 主题会带；普通主题常省略 |
| `title` | string | 纯文本标题 |
| `titleUnedited` | bool | 用户从未改过标题（占位态，如 `"Central Topic"`） |
| `attributedTitle` | array | 富文本分段：`[{"text":"…", "fo:font-weight":"bold", …}]`；与 title 相同则整键省略 |
| `notes` | object | `{"plain":{"content":"纯文本"},"realHTML":{"content":"<p>…</p>"}}`；无备注时省略；两个子键都可缺省 |
| `notesDisplay` | `"block"`/`"icon"` | 备注常显 / 只显示图标 |
| `labels` | string[] | 标签，如 `["Monday"]` |
| `image` | object | `{"src":"xap:resources/<hash>.svg", "width":…, "height":…, "align":…, "lockRatio":…, "borderColor":…, "borderWidth":…, "shadowVisible":…, "opacity":…, "isMathJaxImage":true}`；除 `src` 外均可省 |
| `customWidth` | number | 手工拖宽后的像素宽 |
| `href` | string | **链接总入口**：网页 `https://…`、本地文件 `file:…`、主题链接 `xmind:#<topicId>`、附件/图片 `xap:resources/…` 与 `xap:attachments/…` |
| `markers` | array | `[{"markerId":"people-blue"}]`，markerId 见官方标记名（`priority-1`…`priority-7`、`task-start` 等） |
| `position` | `{x,y}` | 仅浮动主题/浮动节点有，绝对坐标 |
| `branch` | `"folded"` | 折叠状态；展开时省略该键 |
| `structureClass` | string | 分支结构，如 `org.xmind.ui.map.clockwise`、`org.xmind.ui.logic.right` |
| `children` | object | 见 §A.8 |
| `summaries` | array | 概要（除挂在 `children.summary` 外，另在主题上冗余一份） |
| `boundaries` | array | 边界，见 §A.10 |
| `extensions` | array | `[{provider, content, resourceRefs}]`，见 §A.12 |
| `style` | `{id, properties}` | 局部样式覆盖（属性名同 §A.13） |

任务/待办（`CmdOrCtrl+Alt+T`）的持久化位置：读取端从 `e.taskPresentation` / `e.todoStatus` 取，但 `p()` 解构里没有这两个键，推断写在扩展开关 `org.xmind.ui.task`（provider 枚举里有 `Task`）；**具体 JSON 形态 [未证实]**。[安装包]

## A.8 children：四类子节点

```json
"children": {
  "attached": [ … ],   // 主分支子主题（Tab 新建）
  "detached": [ … ],   // 自由/浮动主题（脱离父级结构，带 position）
  "summary":  [ … ],   // 概要括起的主题（简写：由父主题 summaries 描述范围）
  "callout":  [ … ]    // 标注（Callout），挂在被标注主题下
}
```

- 递归顺序固定为 attached → detached → summary → callout（遍历代码逐字：`children.attached … children.detached … children.summary … children.callout`）。[安装包]
- `detached` 在序列化时被合并回 `children`：`{...原有键, detached:[...]}`。[安装包]
- `callout` 子主题额外带 `callout-shape-class`，取值由普通形状映射而来（`topicShape.ellipse` → `calloutTopicShape.balloon.ellipse` 一类）。**36 个内置模板中没有任何 callout 实例**，字段形态 [未证实]。[安装包]+[样本]

## A.9 summaries（概要）

挂在**父主题的 `summaries` 数组**（同时冗余进 `children.summary`）。真实样例：

```json
"summaries": [
  {"id":"d1823cb7-7012-41a9-9de8-26e05aae49c3","range":"(0,1)",
   "topicId":"f1522274-95fc-41f3-8198-45b448fc20b5"}
]
```

- `range` 是**闭开区间的子主题下标**（`(start,end)`，覆盖 attached 列表中 start…end-1）。
- `topicId` 指向概要主题自身（在 `children.summary` 里）。
- 概要主题的样式在 `children.summary[].style`，主题级还可能带 `style` 覆盖。范围写法 [安装包]，`(0,1)` 实测 [样本]。

## A.10 relationships / boundaries

**关系线**（sheet 级）：

```json
{"id":"aab3e58d-…","end1Id":"0e39ed2b-…","end2Id":"511c67ae-…",
 "controlPoints":{"0":{"angle":0.5235987755982988,"amount":0.33},
                  "1":{"angle":0.5235987755982988,"amount":0.33}},
 "style":{"id":"4d18238b-…","properties":{
    "line-width":"2","line-pattern":"solid",
    "shape-class":"org.xmind.relationshipShape.straight",
    "arrow-begin-class":"org.xmind.arrowShape.square",
    "arrow-end-class":"org.xmind.arrowShape.square"}}}
```

- 端点：`end1Id` / `end2Id` 是主题 id；连到画布边缘时用特殊 id（未取全，[未证实]）。
- 控制点：`controlPoints.{0,1}`（`angle` 弧度 + `amount` 比例）、`lineEndPoints.{0,1}`、`flexibleControlPoints`（手工拖拽后的贝塞尔点）。
- 可有 `title` / `attributedTitle`（关系线文字）。

**边界**（挂在 topic 的 `boundaries`）：

```json
{"id":"26256888-…","range":"master",
 "style":{"id":"441adbb2-…","properties":{"svg:fill":"#FF5F6EFF","line-color":"#FF5F6EFF"}}}
```

- `range`：`"master"` 表示包住整个分支（父主题 + 全部子主题）；否则为 `"(start,end)"` 子主题下标区间（`"parent"===rangeType ? "master" : "(start,end)"`）。
- 颜色注意：`#FF5F6EFF` 是 **8 位 RRGGBBAA**（末两位 alpha）。[样本]

## A.11 markers / labels / legend / customMarkerGroups

- 内置标记：`markers: [{"markerId":"people-blue"}]`；优先级即 `priority-1` … `priority-7`（对应 `CmdOrCtrl+1..7`）。
- 标签：`labels: ["Monday"]`（纯字符串数组，无样式）。
- 自定义标记组在 sheet：`customMarkerGroups: [{"id":…, "markers":[{"id":…,"name":…,"resource":"xap:resources/…"}]}]`。
- `legend` 控制画布上的标记图例区域：`{"visibility":"hidden","position":{"x":0,"y":0}}`。

## A.12 extensions：能力扩展（音频、公式、编号、矩阵…）

数组元素统一形态 `{provider, content, resourceRefs}`；`resourceRefs` 内的 `xap:` 会被登记进 resources 清单。provider 枚举（逐字，来自安装包）：

| provider | 用途 | content 形态 |
|---|---|---|
| `org.xmind.ui.audionotes` | 音频备注 | `resources[0]` = `xap:` 音频 URL（读取端硬性要求以 `xap:` 开头） |
| `org.xmind.ui.mathJax` | 公式（LaTeX） | `content.content` = LaTeX 源码；另生成 SVG 资源 + `image.isMathJaxImage:true` |
| `org.xmind.ui.webVideo` | 网页视频 | 含视频 URL / 平台信息（细节 [未证实]） |
| `org.xmind.ui.spreadsheet` | 矩阵/表格 | `content[0].content` 为单元格数组（行×列） |
| `org.xmind.ui.grid` | 网格 | 未证实 |
| `org.xmind.ui.skeleton.structure.style` | 结构样式预设 | `content:{centralTopic, mainTopic}`，如 `{"centralTopic":"org.xmind.ui.map.clockwise","mainTopic":"org.xmind.ui.logic.right"}` |
| `org.xmind.ui.numbering` | 自动编号 | `{pattern, tiered, fixedIndex}` |
| `org.xmind.ui.task` | 任务/待办 | 未证实 |
| `org.xmind.ui.extended-style` | 扩展样式 | 未证实 |
| `org.xmind.ui.working-day-settings` | 甘特工作日 | 未证实 |

其中 `skeleton.structure.style` 是内置模板里**唯一**出现的 provider（29 次/36 个模板），矩阵、公式、音频在内置模板中均无实例。[样本]

## A.13 style / theme：属性名体系

样式不是自定义字段，而是**仿 CSS 的属性字典**（`fo:` = XSL-FO 命名空间，`svg:` = SVG），默认值统一写 `"inherited"`。实测键名：

**文字**：`fo:font-family`（`"NeverMind"`）、`fo:font-size`（`"30pt"`/`"18pt"`/`"14pt"`）、`fo:font-weight`（`800`/`600`/`400`）、`fo:font-style`（`italic`）、`fo:color`（`"inherited"` 或 `#RRGGBB`）、`fo:text-transform`、`fo:text-decoration`、`fo:text-align`。

**形状/线**：`svg:fill`、`fill-pattern`、`line-width`、`line-color`、`line-pattern`、`line-class`（`org.xmind.branchConnection.curve` / `.roundedElbow`）、`shape-class`（`org.xmind.topicShape.roundedRect`）、`arrow-end-class`、`border-line-color` / `border-line-width` / `border-line-pattern`、`alignment-by-level`。

**画布线型**：`svg:fill`、`multi-line-colors`（空格分隔的色带，如 `#FF6B6B #FF9F69 …`）、`color-list`（同样空格分隔）、`line-tapered`（`none`）。

**这些属性的实测取值**（37 个真实文件统计，`[样本]`）：

| 属性 | 实测出现过的值 |
|---|---|
| `structureClass`（分支结构） | `org.xmind.ui.map.clockwise`、`org.xmind.ui.logic.right`、`org.xmind.ui.logic.left`、`org.xmind.ui.org-chart.down`、`org.xmind.ui.org-chart.up`、`org.xmind.ui.treetable.toptitle`、`org.xmind.ui.timeline.through.vertical`、`org.xmind.ui.brace.right` |
| `line-pattern` | `solid`、`handdrawn-solid`、`dash`、`handdrawn-dash`、`dot`、`dash-dot`、`none`、`inherited` |
| `fill-pattern` | `solid`、`none`、`crossing`、`solid-hand-drawn` |
| `branch` | 只有 `"folded"` 一种（展开时不写该键） |
| `titleUnedited` | 只见到 `true`（改过标题后该键消失） |

`theme` 的键是**主题槽位**，每个槽位 `{id, properties}`：

`map`、`centralTopic`、`mainTopic`、`subTopic`、`floatingTopic`、`summaryTopic`、`calloutTopic`、`importantTopic`、`minorTopic`、`expiredTopic`、`boundary`、`summary`、`relationship`、`level3`，末尾 `skeletonThemeId`、`colorThemeId`。

`theme` 为空对象 `{}` 表示「跟随全局默认主题」（实测 25 版用户文件即如此）。`theme.map.properties` 里的 `color-list` 才是分支配色方案——改它等于换配色，[安装包] 未见独立「配色方案」字段。

## A.14 资源存放规则（图片 / 附件 / 音频 / 公式）

| 类型 | URL 形态 | 实体位置 | 记在哪 |
|---|---|---|---|
| 图片 / 贴纸 / 公式渲染图 | `xap:resources/<64 hex>.<ext>` | zip `resources/` 同名文件 | `topic.image.src`（普通图片）；公式另置 `isMathJaxImage:true` |
| 附件 | `xap:attachments/…` | zip 内同名路径（旧包为 `attachments/<id>.bin`） | **`topic.href`**（读取端 `attachment: f(e.href)` 按 href 分类） |
| 音频备注 | `xap:resources/<hash>.<ext>` | zip `resources/` | extension `org.xmind.ui.audionotes` 的 `resources[0]` |
| 网页/本地文件/主题链接 | `https:` / `file:` / `xmind:#<topicId>` | — | `topic.href`（%`webpage` / `localFileLink` / `topicLink` 三分支） |
| 矩阵单元格里的图片 | `xap:resources/…` | `resources/` | `extensions[].content[0].content[i][j]` |

- 资源清单的生成规则：`resources` 数组 = 内容中所有以 `xap:` 开头的 URL **去掉前 4 个字符**（`e.startsWith("xap:") && o.add(e.slice(4))`）。所以 zip 里的路径就是 URL 冒号后的部分。[安装包]
- 悬空资源会被清理：保存时凡以 `xap:resources` / `xap:attachments` 开头、却不在本次资源清单里的字符串，会从 JSON 中 `delete` 掉。[安装包]
- 文件名是 64 位十六进制（sha256 形态）；**是否为内容哈希 [未证实]**（未做重命名/内容比对实验）。同一份图片重复插入是否共享同一文件名 [未证实]。
- 缩略图：`Thumbnails/thumbnail.png`，实测大小 104 KB ~ 270 KB。[样本]

## A.15 最小可被 XMind 打开的文件（骨架 + 生成方式）

已用 Python 生成并校验过 zip 结构与 JSON 合法性（`zipfile` 可读、`json.loads` 通过）。**未在 XMind GUI 中实际双击打开验证**（调研机不擅自启动 GUI 干扰用户会话），故「能被 XMind 26 正常打开」这一条标 **[未证实]**；结构完全按 26 版内置模板裁剪，风险点仅在于是否强制要求 `Thumbnails/thumbnail.png` 与 `content.xml`。

zip 条目（3 个，条目内容合计 792 字节，zip 文件实为 831 字节）：

```
content.json    564 B
metadata.json   169 B
manifest.json    59 B
```

`content.json`（单行写入，此处格式化展示）：

```json
[
  {
    "id": "cf51cc07-b375-4dd9-9202-08ebd871d130",
    "revisionId": "7f290378-3efb-4cfb-9a71-205d3c9ebacd",
    "class": "sheet",
    "title": "Sheet 1",
    "rootTopic": {
      "id": "f7b76015-9928-45f6-a0b9-abc8165ea2c4",
      "class": "topic",
      "title": "Central Topic",
      "structureClass": "org.xmind.ui.map.clockwise",
      "children": {
        "attached": [
          {"id": "b8147dfe-fec8-47e1-b840-1380f473d318", "title": "Main Topic 1"},
          {"id": "3f2bd9d6-3e47-4721-b670-77f99ab3dc2e", "title": "Main Topic 2",
           "children": {"attached": [
             {"id": "3ca6f0ed-aa02-477b-a12d-dcfd7e51a9ff", "title": "Subtopic"}
           ]}}
        ]
      }
    }
  }
]
```

`metadata.json`：

```json
{"dataStructureVersion":"3","creator":{"name":"Vana","version":"26.05.01107"},"activeSheetId":"cf51cc07-b375-4dd9-9202-08ebd871d130","layoutEngineVersion":"4"}
```

`manifest.json`：

```json
{"file-entries":{"content.json":{},"metadata.json":{}}}
```

生成脚本（与本次实测一致，可直接复用）：

```python
import zipfile, json, uuid

sid, rid, cid = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
content = [{
    "id": sid, "revisionId": rid, "class": "sheet", "title": "Sheet 1",
    "rootTopic": {"id": cid, "class": "topic", "title": "Central Topic",
        "structureClass": "org.xmind.ui.map.clockwise",
        "children": {"attached": [
            {"id": str(uuid.uuid4()), "title": "Main Topic 1"}]}}
}]
meta = {"dataStructureVersion": "3", "creator": {"name": "Vana", "version": "26.05.01107"},
        "activeSheetId": sid, "layoutEngineVersion": "4"}
manifest = {"file-entries": {"content.json": {}, "metadata.json": {}}}

with zipfile.ZipFile("minimal.xmind", "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("content.json", json.dumps(content, ensure_ascii=False))
    z.writestr("metadata.json", json.dumps(meta, ensure_ascii=False))
    z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
```

**若要在真实 XMind 中验证**：双击该文件，若 XMind 报「文件已损坏/版本不支持」，优先补 `Thumbnails/thumbnail.png`（任意 PNG）与 `content.xml` 桩，并把 `dataStructureVersion` 降到 `"2"` 再试。

## A.16 读写实现要点（给 NewMind v1 的落地建议）

1. **写**：只需要 `content.json` + `metadata.json` + `manifest.json` 三个条目即可生成最小文件；zip 用 STORED 或 DEFLATE 都能被读（写入端默认 STORED）。
2. **读**：以 `content.json` 为唯一数据源，忽略 `content.xml`；根可能是数组，也可能（旧版）是对象——读到对象时按 `obj.sheets` 兼容（[未证实]，本次未遇到对象形态的真实文件）。
3. **id**：全用 uuid v4 字符串；关系线/概要/边界靠 id 交叉引用，缺 id 会断链。
4. **资源**：只复制 JSON 中出现的 `xap:` URL 对应文件，并按「URL 去掉 `xap:`」重命名为 zip 路径；不要自作聪明改名。
5. **样式**：属性名照抄 `fo:`/`svg:` 前缀；只写需要覆盖的键，其余留 `"inherited"` 或干脆省略。

---

# B. XMind 26 桌面版快捷键

## B.1 来源与取证情况（先说清楚局限）

| 来源 | 状态 |
|---|---|
| 官方页 `https://xmind.com/user-guide/preferences-shortcuts-new` | **正文未取得**。`web_fetch` 返回 HTTP 200 但只有全站导航 + `(Content truncated)`（页面为前端渲染，静态抓取拿不到表格）；`/zh-hans/` 版同样只拿到左侧目录树；`/user-guide/preferences-shortcuts` 为 404 |
| 官方速查图 `https://xmind.com/assets/d3e711aa5c7c1f90.jpeg` | 本次未取到（pwsh `Invoke-WebRequest` 报 `The SSL connection could not be established`；`r.jina.ai` 代理 `fetch failed`；`web_search` 工具返回上游 404） |
| 仓库既有转述 `docs/research/xmind-macos-hotkeys.md`（2026-11-24，来源标注为官方 Shortcuts 页 + 速查图 + topic-editing-new 等） | **可用**，本文标 `[官方文档·转引]` |
| 安装包 `renderer/common.js` 命令/accelerator 注册表 | **一手取得**：110 条注册项 / 105 个 commandId / 7 条 macOS 覆盖，本文标 `[安装包]` |
| 安装包 `renderer/dialog-keyassist.js`（应用内 Key Assist 面板） | 一手取得：140 条命令、8 分类、官方英文名（label） |

因此下文表中：**Windows / macOS 两列的具体键位以安装包注册表为准**（它就是 App 实际响应的键），凡与官方转述冲突的地方在 §B.4 单列。

## B.2 通用约定

- `CmdOrCtrl`：Windows = `Ctrl`，macOS = `Cmd`（⌘）。
- `Alt`：macOS 上即 `Option`（⌥）。
- 表格里 `W` 列 = Windows 键位，`M` 列 = macOS 键位；`[官方文档·转引]` 表示既有 macOS 研究文件转述的官方条目，`[安装包]` 表示来自注册表（两者都有的写 `[官方+安装包]`）。

## B.3 快捷键总表

### 文件 / 窗口

| 操作 | W | M | 来源 |
|---|---|---|---|
| 新建文件 | `Ctrl+N` | `Cmd+N` | [官方+安装包] |
| 打开 | `Ctrl+O` | `Cmd+O` | [官方+安装包] |
| 保存 | `Ctrl+S` | `Cmd+S` | [官方+安装包] |
| 另存为 | `Ctrl+Shift+S` | `Shift+Cmd+S` | [官方+安装包] |
| 打印 | `Ctrl+P` | `Cmd+P` | [官方+安装包] |
| 关闭窗口 / 文件 | `Ctrl+W` | `Cmd+W` | [安装包]（官方转述记为「未查到官方记录」） |
| 关闭地图窗口（主窗口） | `Ctrl+Shift+W` | `Shift+Cmd+W` | [安装包]（命令名 `closeComplexWindow`） |
| 新建标签页 | `Ctrl+T` | `Cmd+T` | [官方+安装包] |
| 显示/隐藏标签栏 | `Ctrl+Shift+T` | `Shift+Cmd+T` | [官方+安装包] |
| 下一个标签页 | `Ctrl+Tab` | `Ctrl+Tab` | [安装包] |
| 上一个标签页 | `Shift+Ctrl+Tab` | `Shift+Ctrl+Tab` | [安装包] |
| 新建画布（Sheet） | `Ctrl+Alt+N` | `Option+Cmd+N` | [安装包] |
| 上一个 / 下一个画布 | `Shift+Ctrl+[` / `Shift+Ctrl+]` | `Shift+Cmd+[` / `Shift+Cmd+]` | [安装包] |
| 打开设置（Preferences） | `Ctrl+Shift+P` | `Cmd+,` | [安装包]（官方转述：入口为菜单 XMind → Preferences → Shortcuts） |
| 快捷键面板（Key Assist） | `Ctrl+Shift+/` | `Ctrl+/` | [安装包] |
| 全屏 | `Win+Ctrl+F`（未实测） | `Ctrl+Cmd+F` | [安装包]（accelerator 字面为 `Command+Ctrl+F`，Windows 上 `Command` 映射为 Win 键） |
| 退出编辑框 / 关闭浮层 | `Esc` | `Esc` | [安装包] |
| 最小化窗口 | 注册表无 | `Cmd+M` | [官方文档·转引]（安装包中未见该 accelerator） |

### 主题（新建 / 编辑 / 删除）

| 操作 | W | M | 来源 |
|---|---|---|---|
| 新建子主题（Subtopic） | `Tab` 或 `Insert` | `Tab` 或 `Insert` | [官方+安装包] |
| 新建同级主题（之后，Topic After） | `Enter` | `Return` | [官方+安装包] |
| 新建同级主题（之前，Topic Before） | `Shift+Enter` | `Shift+Return` | [官方+安装包] |
| 新建父主题（Parent Topic） | `Ctrl+Enter` | `Cmd+Return` | [官方+安装包] |
| 进入文本编辑 | `Space` 或 `F2` 或双击 | `Space` 或双击 | [官方+安装包] |
| 编辑中确认 | `Enter` | `Return` | [官方文档·转引]（推断项，官方未单列） |
| 编辑中换行 | `Shift+Enter` | `Shift+Return` | [官方+安装包]（官方文档同时把 `Shift+Return` 用作「新建之前的同级」——同一组合在编辑态与选中共存，见 §B.4） |
| 删除主题（连子树） | `Delete` / `Backspace` | `Delete`（⌫） | [官方+安装包] |
| 只删当前主题、子主题上移（Delete Single Topic） | `Ctrl+Delete` / `Ctrl+Backspace` | `Cmd+⌫` | [官方+安装包] |
| 编辑备注 | `Shift+Ctrl+N` | `Shift+Cmd+N` | [官方+安装包] |
| 编辑标签 | `Shift+Ctrl+L` | `Shift+Cmd+L` | [安装包] |
| 编辑超链接 | `Ctrl+K` | `Cmd+K` | [官方+安装包] |
| 插入本地图片 | `Shift+Ctrl+I` | `Shift+Cmd+I` | [安装包] |
| 待办（To-do） | `Ctrl+Alt+T` | `Option+Cmd+T` | [安装包] |
| 插入关系线 | `Shift+Ctrl+R` | `Shift+Cmd+R` | [安装包]（官方转述为 `Shift+Cmd+L`，冲突，见 §B.4） |
| 插入边界 | `Shift+Ctrl+B` | `Shift+Cmd+B` | [官方+安装包] |
| 插入概要（Summary） | 注册表无此 accelerator | `Shift+Cmd+]` | 官方转述 [官方文档·转引]；安装包中未找到对应命令（**缺口**） |
| 插入标记 1–7 | `Ctrl+1` … `Ctrl+7` | `Cmd+1` … `Cmd+7` | [官方+安装包] |
| 剪贴板只保留纯文本 | `Shift+Ctrl+-` | `Shift+Cmd+-` | [安装包] |

### 文本样式

| 操作 | W | M | 来源 |
|---|---|---|---|
| 加粗 / 斜体 / 下划线 | `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | `Cmd+B` / `Cmd+I` / `Cmd+U` | [安装包] |
| 增大 / 减小字号 | `Shift+Ctrl+.` / `Shift+Ctrl+,` | `Shift+Cmd+.` / `Shift+Cmd+,` | [安装包] |
| 极重要 / 重要 / 删除线 / 默认 样式 | `Shift+Alt+1` / `2` / `3` / `0` | `Shift+Option+1` / `2` / `3` / `0` | [安装包] |
| 复制样式 / 粘贴样式 | `Ctrl+Alt+C` / `Ctrl+Alt+V` | `Option+Cmd+C` / `Option+Cmd+V` | [官方+安装包] |
| 重置样式 | `Ctrl+Alt+0` | `Option+Cmd+0` | [安装包] |
| 把当前样式套到同类型主题 | `Alt+Ctrl+U` | `Option+Cmd+U` | [安装包] |

### 选择 / 移动

| 操作 | W | M | 来源 |
|---|---|---|---|
| 方向键导航（上下左右选主题） | `↑↓←→` | `↑↓←→` | [安装包]（官方转述记为「未查到官方记录」） |
| 扩选（带 Shift） | `Shift+方向` | `Shift+方向` | [安装包] |
| 选中并聚焦中心主题 | `Ctrl+R` | `Cmd+R` | [官方+安装包] |
| 与相邻同级主题交换位置 | `Alt+方向`（↑↓ 上下移、←→ 换层） | `Option+方向` | [官方+安装包]（官方：⌥+↑↓ 调序） |
| 移到最前 / 最后 | `Alt+Ctrl+↑` / `Alt+Ctrl+↓` | `Option+Cmd+↑` / `Option+Cmd+↓` | [安装包] |
| 全选 | `Ctrl+A` | `Cmd+A` | [官方+安装包] |
| 剪切 / 复制 / 粘贴 / 复写 | `Ctrl+X` / `C` / `V` / `D` | `Cmd+X` / `C` / `V` / `D` | [官方+安装包] |
| 查找 / 替换 | `Ctrl+F` | `Cmd+F` | [官方+安装包] |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` | `Cmd+Z` / `Shift+Cmd+Z` | [官方+安装包] |

### 折叠 / 视图 / 缩放

| 操作 | W | M | 来源 |
|---|---|---|---|
| 折叠 / 展开当前分支（toggle） | `Ctrl+/` | `Cmd+/` | [官方+安装包] |
| 全部折叠 / 全部展开（toggle） | `Ctrl+Alt+/` | `Option+Cmd+/` | [官方+安装包]（官方转述为 `Shift+Cmd+/`） |
| 只显示当前分支（隐藏其它分支，Show Branch Only） | `Ctrl+;` | `Cmd+;` | [安装包] |
| 按层级折叠/展开 1–9 | `Alt+Ctrl+1` … `Alt+Ctrl+9` | `Option+Cmd+1` … `Option+Cmd+9` | [安装包]（官方转述记为「未查到官方记录」） |
| 放大 | `Ctrl+=`（或 `Shift+Ctrl+=`） | `Cmd+=` | [官方+安装包]（官方另有 ⌘+滚轮上滚） |
| 缩小 | `Ctrl+-` | `Cmd+-` | [官方+安装包]（官方另有 ⌘+滚轮下滚） |
| 实际大小 | `Ctrl+0` | `Cmd+0` | [官方+安装包] |
| 适应画布 / 平移 | 注册表无 | 无 | [未证实]：官方转述亦记「未查到官方记录」；鼠标拖拽/滚轮平移 |
| ZEN 模式 | `Ctrl+Alt+F` | `Option+Cmd+F` | [官方+安装包] |
| 地图 / 大纲（Outliner）切换 | `Shift+Ctrl+M` | `Shift+Cmd+M` | [安装包] |
| 显示/隐藏格式面板（样式） | `Ctrl+]` | `Cmd+]` | [安装包]（`workbench.toggleTopicPanel`，官方英文名 Show Format Panel - Style） |
| 演示模式（Pitch） | `Ctrl+Alt+P` | `Option+Cmd+P` | [安装包] |
| 甘特图 | `Ctrl+Alt+G` | `Option+Cmd+G` | [安装包] |
| 新建画布区（Zone） | `Ctrl+Alt+Z` | `Option+Cmd+Z` | [安装包] |
| 画布快照（Map Shot） | `F7` | `Shift+Cmd+P` | [安装包] |

### 演示模式（Pitch）内部按键

演示模式在进入时接管键盘，硬编码于 Key Assist 面板（`accelerator` 数组，`"||"` 是候选分隔符不是按键）：

| 操作 | 键 |
|---|---|
| 下一步 | `Space` / `→` / `↓` |
| 上一步 | `←` / `↑` |
| 跳过当前分支 | `Shift+→` |
| 回到父主题 | `Shift+←` |
| 退出 | `Esc` / `Q` |
| 开关动画 | `A` |
| 查看快捷键 | `?` |

[安装包]

### 甘特图（Gantt）内部按键

`↑↓←→` 单元格导航、`Enter` 编辑单元格、`Ctrl/Cmd+A` 全选。[安装包]

## B.4 冲突与未证实清单（重点）

| # | 项目 | 官方转述 | 安装包（实际生效） | 处理建议 |
|---|---|---|---|---|
| 1 | 插入关系线 | `Shift+Cmd+L` | `Shift+CmdOrCtrl+R` | 以安装包为准；官方速查图可能是旧版或不同平台。**不要**把官方那条当作 26 版事实 |
| 2 | 展开单个子节点 | 用户指南写「折叠 ⌘+/、展开 ⇧+/」（不对称） | 单一 toggle `Cmd+/` | 按 toggle 实现 |
| 3 | 全部折叠/展开 | `Shift+Cmd+/` | `Option+Cmd+/`（`Ctrl+Alt+/`） | 以安装包为准；`Shift+Cmd+/` 在安装包里是 **Key Assist**（mac 为 `Ctrl+/`） |
| 4 | 概要 Summary | `Shift+Cmd+]` | 命令 `editor.addSummary` **存在但无任何 accelerator**；且 `Shift+CmdOrCtrl+]` 已被 `editor.nextSheet`（下一个画布）占用 | 官方那条在 26 版**不成立**。要加概要只能走菜单/工具条，或用快捷键面板自定义。**标未证实（官方旧版）** |
| 5 | 关闭文件 | 官方未记录 | `Cmd+W` / `Ctrl+W` | 以安装包为准 |
| 6 | 方向键导航 / 按层级折叠 | 官方未记录 | 有（见上表） | 以安装包为准 |
| 7 | 换行 vs 新建前一同级 | 官方同一组合 `Shift+Return` 两用 | 安装包同样两用（编辑态=换行，选中态=新建之前的同级） | 由焦点状态区分，不冲突 |
| 8 | 打开设置 | 菜单 XMind → Preferences | `Cmd+,` / `Ctrl+Shift+P` | 两者都对（菜单项 + 快捷键） |
| 9 | 标注 / 附件 / 音频备注 / 公式 / 任务 等 | — | 命令存在但**无默认键位**（见 §B.6） | 以安装包为准：这些只能走菜单、面板或自定义快捷键 |

## B.5 Key Assist 面板（应用内「快捷键」面板）

**140 条命令、8 个分类**（逐字 + 条数）：

| 分类 | 条数 |
|---|---|
| `General` | 29 |
| `Insert Topics & Elements` | 31 |
| `Edit Text & Style` | 18 |
| `Numbering` | 3 |
| `Select & Move` | 17 |
| `Adjust Map & View` | 21 |
| `Export` | 9 |
| `Tools & Others` | 12 |

- 140 条中 **65 条有默认键位**（运行时从命令注册表取，即 §B.3 的表），**75 条没有**（见 §B.6）。
- 每条带**官方英文名**（`label`），因此这份表可以当「功能清单」用：XMind 26 的全部可命令化操作都在这里。
- 面板本身没有硬编码键位，唯一例外是演示模式那组（§B.3 末）。

## B.6 命令存在、但没有默认快捷键的操作（75 条摘录）

对实现很重要的一条结论：**XMind 26 大量功能只有菜单/面板入口，没有默认键**。下表按分类摘录（`commandId` 逐字，便于对照自定义快捷键）：

| 功能（官方名） | commandId | 分类 |
|---|---|---|
| Summary（概要） | `editor.addSummary` | Insert |
| Callout（标注） | `editor.addCallout` | Insert |
| Attachment（附件） | `editor.addAttachmentOnNewTopic` | Insert |
| Audio Note（音频备注） | `editor.addAudioOnNewTopic` | Insert |
| Equation（公式） | `editor.showEquationEditor` | Insert |
| Add Task / Mark as Completed / Uncompleted / Canceled | `editor.showTaskEditor` / `checkTodo` / `uncheckTodo` / `cancelTodo` | Insert |
| Marker / Sticker / Illustration 面板 | `workbench.toggleMarkerPanel` / `toggleStickerPanel` / `toggleIllustrationPanel` | Insert |
| Remove Marker / Label / Link / Note / Sticker | `editor.removeMarker` / `removeLabel` / `removeLink` / `removeNote` / `removeStickerOrImageOrEquation` | Insert |
| Fit Map（适应画布） | `editor.fitMap` | View |
| Fold/Unfold Subtopics (Level 1~9)（单一命令） | `editor.toggleBranchByNumber` | View |
| Enter Line Break（编辑内换行） | `editor.enterLineBreak` | Edit |
| Strikethrough / Uppercase / Lowercase / Capitalize | `editor.strikethroughText` / `uppercaseText` / `lowercaseText` / `capitalizeText` | Edit |
| Align Text Left / Center / Right | `editor.alignTextLeft` / `centerText` / `alignTextRight` | Edit |
| Update Style to Same-Level Topics | `editor.updateStyleToSameLevelTopics` | Edit |
| Numbering：None / Tiered / Start From Begin | `editor.changeNumberingPatternToNone` / `toggleNumberingTieredEnabled` / `toggleNumberingStartsHereEnabled` | Numbering |
| Move Selection / Select Multiple Topics | `editor.moveSelection` / `editor.selectMultipleTopics` | Select |
| Select All Subtopics / Siblings / Same Level / Floating / Relationships / Summaries / Boundaries / Images / Equations / Callouts | `selectAllDescendantTopics` 等 10 条 | Select |
| 导航面板（Topic / Note / Marker & Label） | `workbench.toggleTopicNavigationPanel` 等 3 条 | View |
| 格式面板（Pitch / Map / Skeleton / Color Theme） | `workbench.toggleSlidePanel` 等 4 条 | View |
| 主题计数 / Sheet Bar / 智能参考线 | `editor.toggleTopicCountLabel` / `toggleSheetBar` / `toggleShowGuideline` | View |
| 导出 9 种（PNG / JPEG / SVG / PDF / Markdown / Word / Excel / OPML / TextBundle） | `workbench.exportPng1` … `exportTextBundle` | Export |
| Set File Password | `workbench.setpassword` | Tools |
| Merge Xmind Files / Create Theme / Customize Theme | `mergeXMindFiles` / `createTheme` / `customizeTheme` | Tools |
| Pitch Mode - In Window / Presenter View | `editor.enterPitchModeWindowed` / `enterPitchPresenterViewMode` | Tools |
| New Sheet From Topic / Merge All Windows / New（模板） | `editor.newSheetFromTopic` / `mergeAllWindows` / `newFromTemplate` | General |

> 注意 `editor.addSummary`、`editor.fitMap` 都在这张表里——**官方文档写的 `Shift+Cmd+]`（Summary）在 26 版没有对应键位**，这正是要「以安装包为准」的典型例子。

## B.7 与 NewMind v1 的对齐建议

- **必须对齐**（官方与安装包一致，风险低）：`Tab` 子主题、`Enter` 同级之后、`Shift+Enter` 同级之前、`Ctrl/Cmd+Enter` 父主题、`Delete` / `Ctrl/Cmd+Delete` 两档删除、`Ctrl/Cmd+/` 折叠、`Ctrl/Cmd+=/-/0` 缩放、`Ctrl/Cmd+Z` 撤销、`Shift+Ctrl/Cmd+N` 备注、`Ctrl/Cmd+F` 查找、`Ctrl/Cmd+S` 保存。
- **可对齐但要注明依据是安装包**：方向键导航 + `Shift` 扩选、`Alt+方向` 换位、`Alt+Ctrl/Cmd+↑↓` 移到首尾、`Ctrl/Cmd+;` 只显示当前分支、`Alt+Ctrl/Cmd+1..9` 按层级折叠、`Shift+Ctrl/Cmd+M` 大纲切换。
- **不要照抄官方转述**：关系线 `Shift+Cmd+L`、概要 `Shift+Cmd+]`、全部折叠 `Shift+Cmd+/` —— 与 26 版安装包不符。
- **本机无官方 CLI**：`G:\program\Xmind` 只有 `Xmind.exe` 单文件 + Electron 资源，没有 `xmind-cli` 之类的可执行文件；`.xmind` 的生成/校验只能自己实现（或调 GUI）。[样本]

---

## 附录：未证实项汇总

1. `Thumbnails/thumbnail.png` 缺失时 XMind 26 是否仍能打开（未做 GUI 实测）。
2. 最小样本（§A.15）能否被 XMind 26 正常打开——结构按模板裁剪，但**未双击验证**。
3. `content.json` 是否为「对象而非数组」的旧形态（读取端未见兼容分支，纯属可能）。
4. `callout`（标注）的完整 JSON 形态——36 个内置模板无实例，仅从形状映射代码推断。
5. `org.xmind.ui.task`（待办）的持久化字段——读取端用 `taskPresentation` / `todoStatus`，序列化器未列出。
6. `org.xmind.ui.grid`、`org.xmind.ui.extended-style`、`org.xmind.ui.webVideo`、`org.xmind.ui.working-day-settings` 的 `content` 结构。
7. `resources/<64hex>` 是否等于内容 sha256（未做内容比对）。
8. `cache.json` 的结构与用途（常量存在，实测样本未出现）。
9. 加密文件的具体算法/迭代次数默认值（`encryption-data` 字段名已确认，未生成加密样本反解）。

## 来源

- **安装包**：`G:\program\Xmind\resources\app.asar`（216,973,243 字节），解包后关键文件：
  - `renderer/1857.js`：`content.json` 序列化器（`u()` / `f()` / `h()` / `p()` / `m()` / `b()` / `A()`）与 provider 枚举
  - `renderer/3310.js`：归档读写与全部格式常量（模块 36076）、JSZip 打包
  - `renderer/1164.js`：`save()` 保存流程、`withArchiveMetadata`、逐条目密码加密
  - `renderer/4289.js`：遍历/渲染时暴露的字段（children 四类、sheet.relationships）
  - `renderer/7953.js`：href 分类（webpage / localFileLink / topicLink / attachment）、音频备注与公式读取
  - `renderer/7608.js`：右键菜单与插入附件/图片的命令形态
  - `renderer/common.js`：110 条 `{commandId, accelerator, darwin}` 命令表（105 个不同命令）
  - `renderer/dialog-keyassist.js`：Key Assist 面板 140 条命令 / 8 分类 / 官方英文名（label）
  - 模块 20603（`const n="3"`）、模块 74496（metadataKeys）：版本号与 metadata 路径
- **样本**：
  - `static/snowbird/resource/templates/files/basic/mind_map.xmind`（以及同目录 36 个官方模板）
  - `static/mas-demo/The_Use_of_Mind_Mapping.xmind`（带 `resources/*.svg` 的真实文件）
  - `C:\Users\wangf-q\AppData\Roaming\Xmind\Electron v3\vana\file-cache\902ab04bcbcab35ec924ea732f\7f58188ea33a207ac746c9a6bb.xmind`（Vana 25.04 保存的真实文档，1160 主题，161 KB content.json）
- **官方文档（转引）**：`docs/research/xmind-macos-hotkeys.md`（2026-11-24 调研），其一手来源为
  - <https://xmind.com/user-guide/preferences-shortcuts-new> 与官方速查图 <https://xmind.com/assets/d3e711aa5c7c1f90.jpeg>
  - <https://xmind.com/user-guide/topic-editing-new>、`/fold-unfold-subtopic-new`、`/zoom-in-out-new`、`/note-new`、`/text-new`
  - <https://xmind.com/blog/shortcuts-combo-of-xmind-zen>

> 抓取限制记录（便于复现）：本次 `web_fetch` 对 `/user-guide/preferences-shortcuts-new` 与 `/zh-hans/user-guide/preferences-shortcuts-new` 均返回 HTTP 200 但正文被截断为导航壳；`Invoke-WebRequest` 因 TLS 握手失败（`The SSL connection could not be established`）无法下载速查图；`r.jina.ai` 代理 `fetch failed`；`web_search` 工具返回上游 404。故「官方 26 正文」本次未取得，相关结论只能标注为转引。
