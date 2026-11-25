# NewMind v1：Obsidian 自定义图视图与持久化公开 API 调研

- 调研日期：2026-11-25
- 范围：桌面端 Obsidian；TypeScript + SVG；一张图对应一个专用 `.md`，文件含 `newmind: true` frontmatter 与唯一 JSON 代码块。
- 一手来源基线：[`obsidianmd/obsidian-api` master 的 `package.json` 为 `obsidian@1.14.4`](https://github.com/obsidianmd/obsidian-api/blob/master/package.json)；[`obsidian-sample-plugin` master，调研时提交 `07ceb81d1fb3384af611ebf665a1ec42a7e5926d`](https://github.com/obsidianmd/obsidian-sample-plugin/tree/07ceb81d1fb3384af611ebf665a1ec42a7e5926d)。
- 标记约定：**已证实**＝官方文档或 `@public` 类型声明直接承诺；**建议**＝基于这些契约得出的 NewMind 设计；**未知/需原型**＝公开材料没有保证，必须用桌面运行时验证。

## 结论摘要

| 问题 | 结论 |
| --- | --- |
| 基类 | 选 `TextFileView`，不是另起一套 `ItemView + Vault.modify` 持久化。`EditableFileView` 本身只增加“可编辑文件视图”语义，没有文本保存管线。 |
| 保存 | 默认只在关闭时保存；每次图模型变更后调用 `requestSave()`，其 debounce 为 2 秒。需要立即落盘时 `await save()`。不要在同一编辑路径再并行调用 `Vault.modify()`。 |
| 普通 Markdown | **不要** `registerExtensions(['md'], VIEW_TYPE_NEWMIND)`；它没有按 frontmatter 过滤的能力。默认仍由 `markdown` 视图打开，确认严格布尔标记后才切换当前 leaf。 |
| `file-open` | 是打开后的通知，不带 leaf，也没有取消/veto 参数；只能事后、幂等地切换，不能拦截普通 Markdown 首次打开。 |
| 重启恢复 | `ViewState.state` 官方明确会序列化到 workspace layout。保留 `FileView.getState/setState` 的父类行为，并以稳定 view type 注册。后台 leaf 可能是 deferred view。 |
| 外部修改 | 用 `Vault.on('modify')` 检测，用 `Vault.read()` 取当前文本；独立读改写优先 `Vault.process()`。没有查到公开的“冲突事件”、CAS 保存或修改来源标记。 |
| 文件创建 | `Vault.create()` 已存在会抛错；当前公开声明没有通用 `Vault.getAvailablePath()`，应自行枚举候选名并用 `create()` 兜底竞态。 |
| 构建 | 跟随官方 sample：`src/main.ts` → esbuild CJS `main.js`，`obsidian` external；本地安装目录至少需要 `manifest.json`、`main.js`、`styles.css`。NewMind 设置 `isDesktopOnly: true`。 |

---

## 1. `TextFileView` / `EditableFileView` 生命周期与保存

来源：[完整 `obsidian.d.ts`](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts)、[`TextFileView` 参考](https://docs.obsidian.md/Reference/TypeScript+API/TextFileView)、[`FileView` 参考](https://docs.obsidian.md/Reference/TypeScript+API/FileView)。

### 1.1 类关系与真实职责

**已证实：** `TextFileView extends EditableFileView`，`EditableFileView extends FileView`，`FileView extends ItemView`。`EditableFileView` 的公开声明没有新增保存方法；其注释只说明标题可编辑以重命名文件、内容可以只读。真正提供纯文本加载/保存契约的是 `TextFileView`。

| 成员（准确签名） | 官方承诺的职责 | NewMind 应怎样做 |
| --- | --- | --- |
| `data: string` | 公开的 “in-memory data” 字段。 | 可保存当前完整 Markdown 文本，但必须与图模型保持单一真源；不要假设每次 SVG 操作会自动更新它。 |
| `requestSave: () => void` | 请求保存，debounce 2 秒。 | 只在用户已改变图模型后调用；不要在 `setViewData()`、重绘或 `clear()` 中调用。 |
| `save(clear?: boolean): Promise<void>` | 保存文件；`clear` 决定保存后是否清视图。 | 需要明确落盘边界时 `await save()` 并处理错误；常规编辑使用 `requestSave()`。不要常规调用 `save(true)` 清掉正在编辑的视图。 |
| `getViewData(): string` | 保存时调用，以取得要写入文件的编辑器内容。 | 返回**完整 Markdown 文档**，不只是 JSON：frontmatter、唯一 `json` fenced block 及其余需要保留的内容。 |
| `setViewData(data: string, clear: boolean): void` | 加载文件文本到编辑器；`clear=true` 表示打开完全不同的文件。 | 解析并校验标记、唯一 JSON 块和 schema，然后重建模型/画布。`clear=true` 时清掉上一文件的 undo、selection、pan/zoom、索引等。解析失败不得自动重写原文件。 |
| `clear(): void` | 清编辑器；尤其要清旧文件的 undo-redo 和缓存/索引。 | 清内存模型与每文件 UI 状态，不是把空字符串写回 Vault，也不应触发保存。 |
| `onLoadFile(file: TFile): Promise<void>` | `TextFileView` 读取文件，并把内容交给 `setViewData()`。 | 通常不覆写；确需覆写时必须保留 `await super.onLoadFile(file)` 的读取/装载行为。 |
| `onUnloadFile(file: TFile): Promise<void>` | 先保存未保存变更。 | 通常不覆写；确需覆写时先保证 `await super.onUnloadFile(file)`，再释放会让 `getViewData()` 失效的资源。 |
| `onRename(file: TFile): Promise<void>` | 文件重命名时的 `FileView` hook。 | 若视图有按 path 建索引的缓存，在此更新；不能用 metadata `changed` 代替 rename。 |
| `canAcceptExtension(extension: string): boolean` | 判断此文件视图能否接收某扩展名；参数不含前导点。 | 它只收到扩展名，收不到 path/frontmatter，**不能**承担“仅 `newmind: true`”判断。 |

视图通用生命周期仍按官方 [Views 指南](https://docs.obsidian.md/Plugins/User+interface/Views)：`onOpen()` 建 UI，`onClose()` 清资源；`onUnloadFile()` 的“保存旧文件”与 `onClose()` 的“销毁组件”不是同一职责。

### 1.2 保存时机与 `Vault.modify()` 的配合

**已证实：**

1. 官方注释原文语义是：默认只在视图关闭时保存；要 autosave，编辑器应在内容改变时调用 `this.requestSave()`。
2. `requestSave()` 延迟约 2 秒，返回 `void`，不是可等待的落盘 Promise。
3. `onUnloadFile()` 会先保存未保存内容；`save()` 返回 `Promise<void>`。
4. Obsidian 的 `quit` 事件明确写着 **“Not guaranteed to actually run”**，不能把最后保存押在 quit handler 上（[`Workspace.on('quit')`](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts)）。

**建议：NewMind 只允许一条常规保存链：**

```text
SVG/表单操作 → 更新内存图模型 → 标 dirty → requestSave()
                                      ↓（需要立即保存时）
                                   await save()
                                      ↓
                 TextFileView 调 getViewData() → 完整 Markdown 落盘
```

- **不要**在同一个编辑回调里又 `Vault.modify(file, text)`。手动写完后，`TextFileView` 的 debounce/unload 保存仍可能再次写旧文本，形成双写覆盖。
- `Vault.modify(file, data, options?)` 适合视图外的整文件替换；若依据当前文本做修改，官方 [Vault 指南](https://docs.obsidian.md/Plugins/Vault) 要求优先 `Vault.process()`。
- 若外部服务确实写了当前打开的文件，视图必须经第 5 节的 dirty/冲突协调重新装载；不能“手动 modify 后继续当作 TextFileView 没有状态”。
- 官方没有在这些注释中定义保存失败重试、冲突回调或 `requestSave()` 的错误上报接口；这些是**未知/需原型**，调用 `save()` 时应自行 `catch` 并保留可恢复的内存副本。

### 1.3 私有或不推荐的做法

- 运行时对象里能看见、但不在 `@public` 声明中的 registry、dirty flag、debouncer、文件打开/保存内部方法，一律不调用、不 monkey-patch。
- 不通过替换 `WorkspaceLeaf.openFile`、全局拦截 DOM 点击或改写内建 `markdown` view type 来实现路由。
- `Workspace.activeLeaf` 虽仍是 public，但声明标了 `@deprecated The use of this field is discouraged`；优先 `getActiveViewOfType()`、`getLeaf()`、`active-leaf-change` 提供的 leaf。
- 普通 vault 文档不要用 Node `fs` 或底层 Adapter 绕过 Vault 写入；Adapter 并非一概私有，但此场景会丢失 Vault 层协调语义，且无必要。
- 不让 `getViewData()` 在解析失败后返回空模板；那会把用户原文件“修复”为空白。保留原始文本并显示错误，等用户明确处理。

---

## 2. 注册、选择性打开与重启恢复

### 2.1 公开签名与扩展名限制

```ts
Plugin.registerView(type: string, viewCreator: ViewCreator): void
Plugin.registerExtensions(extensions: string[], viewType: string): void
WorkspaceLeaf.setViewState(viewState: ViewState, eState?: any): Promise<void>
WorkspaceLeaf.openFile(file: TFile, openState?: OpenViewState): Promise<void>

interface ViewState {
  type: string;
  state?: Record<string, unknown>;
  active?: boolean;
  pinned?: boolean;
  group?: WorkspaceLeaf;
}
```

来源：[`Plugin.registerView`](https://docs.obsidian.md/Reference/TypeScript+API/Plugin/registerView)、[`Plugin.registerExtensions`](https://docs.obsidian.md/Reference/TypeScript+API/Plugin/registerExtensions)、[`WorkspaceLeaf.setViewState`](https://docs.obsidian.md/Reference/TypeScript+API/WorkspaceLeaf/setViewState)、[`ViewState`](https://docs.obsidian.md/Reference/TypeScript+API/ViewState)。

**已证实：**

- `registerView()` 的 creator 会被多次调用；官方 Views 指南要求 creator 不做副作用，不在插件中另管 view 引用，后续用 `getLeavesOfType()` 与 `instanceof` 找实例。
- `registerExtensions()` 是“扩展名 → view type”的静态关联，没有 predicate/frontmatter 参数。
- `FileView.canAcceptExtension()` 也只得到扩展名，不能检查某文件内容。
- 因而 `registerExtensions(['md'], 'newmind-graph')` 会关联全部 `.md`，违反 NewMind 的约束。

**未知/需原型：** 官方公开注释没有承诺 `registerExtensions(['newmind.md'], …)` 能识别复合扩展，也没有给出匹配优先级。`foo.newmind.md` 可用作命名约定，但不能作为已证实的分发机制。

### 2.2 不劫持普通 Markdown 的推荐路由

**建议：完全不调用 `registerExtensions()`。** 默认打开仍是内建 `markdown`，确认标记后再在当前 leaf 切换：

```ts
const VIEW_TYPE_NEWMIND = 'newmind-graph';

// Plugin.onload()
this.registerView(VIEW_TYPE_NEWMIND, (leaf) => new NewMindView(leaf));

// 路由中切换一个已确认的图文件；不是完整产品代码。
const current = leaf.getViewState();
await leaf.setViewState({
  ...current,
  type: VIEW_TYPE_NEWMIND,
  state: { ...current.state, file: file.path },
  active: true,
});
```

上面的调用全部使用公开类型；但须特别注明：`ViewState.state` 的通用可序列化能力是**已证实**，而 `FileView` 的公开参考没有逐字列出其 `state.file` 键的内部协议。因此 **`file: file.path` 的装载/恢复细节列为首个原型验证项**，不能把该键说成已在公开声明中完整规定。若原型证明不足，应停留在公开 `openFile()` / `setViewState()` 组合上继续验证，而不是调用私有 API。

标记判断：

```ts
import { parseFrontMatterEntry } from 'obsidian';

const marked = parseFrontMatterEntry(
  this.app.metadataCache.getFileCache(file)?.frontmatter,
  'newmind',
) === true;
```

- **已证实：** [`MetadataCache.getFileCache(file: TFile): CachedMetadata | null`](https://docs.obsidian.md/Reference/TypeScript+API/MetadataCache/getFileCache) 可返回 `null`；`CachedMetadata.frontmatter` 可选；[`parseFrontMatterEntry(frontmatter, key)`](https://docs.obsidian.md/Reference/TypeScript+API/parseFrontMatterEntry) 是公开读取入口。
- **建议：** 只接受 YAML 布尔值 `true`，不要把字符串 `"true"`、正文中的文本或任意 JSON 代码块当标记。
- 若缓存尚未就绪，可等 `metadataCache.on('changed')` 后重试；也可用 `await vault.read(file)`，只提取文件开头的 YAML frontmatter，再用公开 `parseYaml(yaml: string): any` 解析。不要全文搜索 `newmind:`。
- 读取失败、YAML/JSON 无效、标记缺失时都保持普通 Markdown（fail closed）。缓存就绪时序本身没有在这些公开注释中被保证，属**需原型**。

事件签名：

```ts
workspace.on('file-open',
  callback: (file: TFile | null) => any, ctx?: any): EventRef
workspace.on('active-leaf-change',
  callback: (leaf: WorkspaceLeaf | null) => any, ctx?: any): EventRef
metadataCache.on('changed',
  callback: (file: TFile, data: string, cache: CachedMetadata) => any,
  ctx?: any): EventRef
```

路由必须满足以下不变量：

1. `file-open` 没有 leaf 或 cancel 参数，而且官方说明它可能在新 leaf、已有 leaf 或 embed 中触发。用 `active-leaf-change` 记录目标 leaf；在 `file-open` 中通过 `getActiveViewOfType(MarkdownView)` / `getActiveViewOfType(NewMindView)` 找到活动文件视图，并验证 `view.file?.path === file.path`。不要无条件切换 `activeLeaf`。
2. 标记文件且当前是 `MarkdownView` → 切 NewMind；普通 `.md` 且当前是 Markdown → 直接返回。
3. 当前已是 `NewMindView` 且同一标记文件 → 直接返回；`setViewState()` 引发的后续 `file-open` 因而不会循环。
4. NewMind 视图内导航到未标记 `.md` → 切回 `type: 'markdown'`；下一轮事件看到普通 Markdown 后返回。
5. `await vault.read()` 后再次检查 leaf、path、view type，避免用户已快速打开另一文件时发生陈旧切换；同一 leaf 的切换要串行化。
6. 多窗格、popout、embed、快速连开文件和 metadata 尚未索引的情况都必须做运行时测试。公开 API 不支持“打开前 veto”，所以视觉上先出现普通 Markdown 再切换是可能且合法的。

### 2.3 重启后的状态

**已证实：** `ViewState.state` 的官方描述是 “This gets serialized to the workspace layout.” 因而 v1 最小实现应：

- 在 `onload()` 尽早用稳定字符串注册同一个 view type。
- 不覆写 `FileView.getState()/setState()` 就保留父类文件状态；若以后增加 pan/zoom，返回时展开 `super.getState()`，恢复时调用 `await super.setState(state, result)`，不要丢掉父类字段。
- 不把完整图 JSON 复制进 workspace state；图内容仍以 `.md` 为唯一真源。
- 遵循 [Workspace 指南](https://docs.obsidian.md/Plugins/User+interface/Workspace)，禁用插件时清理由插件添加的自定义 leaves；`detachLeavesOfType(type: string): void` 是公开 API。

**deferred view：** 自 Obsidian 1.7.2 起，后台 leaf 可先持有 `DeferredView`。遍历恢复的 leaf 时必须先 `instanceof NewMindView`；确需立即装载时 `await workspace.revealLeaf(leaf)` 或少量 `await leaf.loadIfDeferred()`。后者会放弃 deferred 性能优化。来源：[Defer views 指南](https://docs.obsidian.md/Plugins/Guides/Defer+views)。

---

## 3. 命令、ribbon、file-menu 与 Vault 文件 API

### 3.1 入口的准确签名

```ts
Plugin.addRibbonIcon(
  icon: IconName,
  title: string,
  callback: (evt: MouseEvent) => any,
): HTMLElement

Plugin.addCommand(command: Command): Command

workspace.on('file-menu', callback: (
  menu: Menu,
  file: TAbstractFile,
  source: string,
  leaf?: WorkspaceLeaf,
) => any, ctx?: any): EventRef

menu.addItem(cb: (item: MenuItem) => any): this
item.setTitle(title: string | DocumentFragment): this
item.setIcon(icon: IconName | null): this
item.onClick(callback: (evt: MouseEvent | KeyboardEvent) => any): this
```

来源：官方 sample 的 [`src/main.ts`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/src/main.ts)、[Commands](https://docs.obsidian.md/Plugins/User+interface/Commands)、[Context menus](https://docs.obsidian.md/Plugins/User+interface/Context+menus)。

建议至少提供两个可发现的入口：

- ribbon + 命令 `create-newmind-graph`：调用同一个创建服务。
- 文件夹 `file-menu`：“New NewMind graph here”，目标目录为该 `TFolder`。
- Markdown 文件 `file-menu`：“Open as NewMind graph”，点击时重新校验标记；不符合就给 `Notice`，不转换、不写入。构建菜单时 cache 可能未就绪，因此不能只依赖缓存决定是否安全执行。
- ribbon 可以被用户隐藏，所以应有命令作为等价入口。`checkCallback(checking)` 在 `checking=true` 和 `false` 两个分支都要重新验证当前条件。

事件都注册为 `this.registerEvent(this.app.workspace.on(...))`，禁用插件时自动解除。

### 3.2 创建、读取、修改与类型判断

| API | 签名/公开语义 |
| --- | --- |
| 创建文本 | `vault.create(path: string, data: string, options?: DataWriteOptions): Promise<TFile>`；文件已存在会 throw。 |
| 创建目录 | `vault.createFolder(path: string): Promise<TFolder>`；目录已存在会 throw。 |
| 读取后修改 | `vault.read(file: TFile): Promise<string>`；官方要求准备修改时用此而非 `cachedRead()`。 |
| 只展示 | `vault.cachedRead(file: TFile): Promise<string>`。 |
| 整文件写 | `vault.modify(file: TFile, data: string, options?: DataWriteOptions): Promise<void>`。 |
| 原子读改写 | `vault.process(file: TFile, fn: (data: string) => string, options?: DataWriteOptions): Promise<string>`；callback 必须同步，保证读取与写入之间文件不变。 |
| 查 path | `getAbstractFileByPath(path): TAbstractFile \| null`；`getFileByPath(path): TFile \| null`（@since 1.5.7）；`getFolderByPath(path): TFolder \| null`（@since 1.5.7）。 |
| 规范路径 | `normalizePath(path: string): string`。 |
| frontmatter 原子修改 | `fileManager.processFrontMatter(file: TFile, fn: (frontmatter: any) => void, options?: DataWriteOptions): Promise<void>`；callback 同步，可能产生 YAML 错误。 |

`TAbstractFile` 必须用 `instanceof TFile` / `instanceof TFolder` 收窄：

- `TFile`：`path`、`name`、`basename`、`extension`、`parent`、`stat`；`stat` 含 `ctime/mtime/size`。
- `TFolder`：`path`、`name`、`children`、`parent`、`isRoot()`。
- 移动且希望更新链接时用 `FileManager.renameFile()`，而非把 `Vault.rename()` 当作链接重构工具。

来源：[Vault 指南](https://docs.obsidian.md/Plugins/Vault)、[`Vault` 声明](https://docs.obsidian.md/Reference/TypeScript+API/Vault)、[`TFile`](https://docs.obsidian.md/Reference/TypeScript+API/TFile)、[`TFolder`](https://docs.obsidian.md/Reference/TypeScript+API/TFolder)、[`FileManager.processFrontMatter`](https://docs.obsidian.md/Reference/TypeScript+API/FileManager/processFrontMatter)。

### 3.3 唯一文件名

**已证实：** 当前 `obsidian.d.ts` 没有通用 `Vault.getAvailablePath()`；只有 `FileManager.getAvailablePathForAttachment(filename, sourcePath?)`，它是附件路径 API，不应拿来创建图文档。

**建议的公开 API 算法：**

```ts
for (let index = 0; index < 10_000; index++) {
  const suffix = index === 0 ? '' : ` ${index + 1}`;
  const path = normalizePath(`${folder.path}/${baseName}${suffix}.md`);
  if (this.app.vault.getAbstractFileByPath(path)) continue;
  try {
    return await this.app.vault.create(path, serializeEmptyGraphDocument());
  } catch (error) {
    // create() 与检查之间可能被另一操作抢占；只在确有占用者时尝试下一个。
    if (this.app.vault.getAbstractFileByPath(path)) continue;
    throw error;
  }
}
throw new Error('Could not allocate a NewMind filename');
```

初始 `data` 由一个文档构造器统一生成：严格 `newmind: true`、恰好一个 `json` fenced block、带显式文档 schema version。不要让 ribbon、命令、菜单各自拼出不同模板。

---

## 4. Modal 文本输入、SVG/HTML 事件与桌面 manifest

### 4.1 Modal 与文本组件

公开 API：

```ts
class Modal {
  constructor(app: App);
  open(): void;
  close(): void;
  onOpen(): Promise<void> | void;
  onClose(): void;
  contentEl: HTMLElement;
}

new TextComponent(containerEl: HTMLElement)
new TextAreaComponent(containerEl: HTMLElement)
component.getValue(): string
component.setValue(value: string): this
component.setPlaceholder(placeholder: string): this
component.onChange(callback: (value: string) => any): this
```

官方 [Modals 指南](https://docs.obsidian.md/Plugins/User+interface/Modals) 给出 `new Setting(this.contentEl).addText(...)` 输入与 submit callback 的完整示例；多行用 `Setting.addTextArea(cb)` 或直接 `TextAreaComponent`。NewMind 的“输入图名称”用 `TextComponent` 即可；无需为简单文本框引入私有 CodeMirror 句柄。

生命周期推荐：在 `onOpen()` 创建输入和按钮，在 `onClose()` `contentEl.empty()`；提交回调先 `close()` 再调用创建服务，并对异步创建错误显示 `Notice`。

### 4.2 SVG/HTML 创建、事件注册与清理

Obsidian 声明了类型化 DOM helper：

```ts
Node.createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K, o?: DomElementInfo | string,
  callback?: (el: HTMLElementTagNameMap[K]) => void,
): HTMLElementTagNameMap[K]

Node.createSvg<K extends keyof SVGElementTagNameMap>(
  tag: K, o?: SvgElementInfo | string,
  callback?: (el: SVGElementTagNameMap[K]) => void,
): SVGElementTagNameMap[K]
```

`SvgElementInfo.attr` 接受 `string | number | boolean | null`，所以可以创建 `svg`、`g`、`circle`、`path` 等并设置 `viewBox`/几何属性。来源：[HTML elements 指南](https://docs.obsidian.md/Plugins/User+interface/HTML+elements)、[`obsidian.d.ts` 的全局 DOM 扩展](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts)。

```ts
const root = this.contentEl.createDiv({ cls: 'newmind-root' });
const svg = root.createSvg('svg', {
  cls: 'newmind-canvas',
  attr: { viewBox: '0 0 100 100' },
});
svg.createSvg('circle', { attr: { cx: 50, cy: 50, r: 20 } });
```

清理方式：

```ts
this.registerEvent(this.app.vault.on('modify', handler));
this.registerDomEvent(root, 'pointerdown', handler);
this.registerInterval(window.setInterval(tick, 1000));
this.register(() => disposeOtherResource());
```

- `Component.registerEvent(eventRef)`、`register(cb)`、`registerDomEvent()`、`registerInterval()` 会在组件卸载时清理；官方 sample 也使用 `registerDomEvent` 和 `registerInterval`。
- 当前 `registerDomEvent` 的 overload 只覆盖 `Window`、`Document`、`HTMLElement`，**没有 `SVGElement` overload**。推荐在 `root: HTMLElement` 上做 SVG 事件委托；若必须直接绑定 SVG，使用 `addEventListener()` 并配套 `this.register(() => svg.removeEventListener(...))`，不要靠无依据类型断言绕过声明。
- `onOpen()` 建 DOM，`onClose()` 清空内容并释放非注册资源；不要让 document/window 监听器越过 view 生命周期。

样式放插件根目录 `styles.css`，使用带 `newmind-` 前缀的 class 和 Obsidian CSS 变量，避免污染普通 Markdown。

### 4.3 桌面 only

官方 [Manifest 参考](https://docs.obsidian.md/Reference/Manifest) 把 `isDesktopOnly` 列为插件必填 boolean；NewMind 设置：

```json
"isDesktopOnly": true
```

虽然 TypeScript `PluginManifest` 把该字段声明为可选，打包 manifest 应遵循 Manifest 文档的“必填”约束。`id` 只能含小写字母和连字符、不能以 `plugin` 结尾、不能含 `obsidian`；本地开发目录名应与 `id` 一致。

---

## 5. 外部修改检测与保存冲突

### 5.1 可依赖的公开事件/API

```ts
vault.on('modify',
  callback: (file: TAbstractFile) => any, ctx?: any): EventRef
vault.on('delete',
  callback: (file: TAbstractFile) => any, ctx?: any): EventRef
vault.on('rename',
  callback: (file: TAbstractFile, oldPath: string) => any,
  ctx?: any): EventRef

metadataCache.on('changed', callback: (
  file: TFile,
  data: string,
  cache: CachedMetadata,
) => any, ctx?: any): EventRef
```

来源：[`Vault` 事件](https://docs.obsidian.md/Reference/TypeScript+API/Vault)、[`MetadataCache.changed`](https://docs.obsidian.md/Reference/TypeScript+API/MetadataCache/changed)。

- `modify` 后先 `instanceof TFile` 再按 path/对象过滤；要当前内容用 `vault.read(file)`。
- `metadataCache.changed` 在文件完成索引、缓存更新可用时触发，并直接给当前 `data`，适合标记和结构校验；它不是 rename 的替代品。
- 对 rename/delete 更新打开视图的索引和错误状态；只比较 `mtime` 不足以判定语义冲突。
- 当前公开 Vault 事件列表没有 `raw` 事件，也没有“这是本插件保存还是外部程序保存”的来源字段。不要臆造 `vault.on('raw')` 或根据事件顺序假设来源。

### 5.2 NewMind 可实现的协调策略

**建议：**

1. 每个打开视图记录 `lastLoadedText` / `lastSavedText` 和自有 `dirty`；dirty 由真实图编辑设置，成功 `await save()` 后按保存文本清除。
2. 收到当前文件 `modify` 时读取磁盘：
   - 与刚保存/当前序列化文本一致：视为已知回显，不重复渲染。
   - 视图不 dirty 且确为不同文本：通过正常装载路径解析并替换模型，清旧 per-file 状态；不要在 `setViewData()` 中触发保存。
   - 视图 dirty 且磁盘出现不同文本：进入冲突态，保留“磁盘版本”和“内存版本”，让用户选择/合并；不要静默 last-write-wins。
3. 外部服务做独立文本更新时优先 `Vault.process()`。若更新前有异步计算，按官方 Vault 指南：先 `cachedRead()`，完成计算后在 `process()` 的同步 callback 比较当前 `data` 与先前文本；不同则确认或重试。
4. 删除/重命名时停止针对旧 path 的延迟保存，防止把旧文件重新创建或写错对象。

**未知/需原型：**

- `TextFileView` 公共注释没有承诺自动解决磁盘外部修改，也没有冲突专用 hook。
- `Vault.process()` 是原子读改写，不是带版本号的 CAS/分布式锁；公开 API 没有“仅当磁盘仍等于 baseText 才保存，否则不写”的独立事务接口。
- `process()` 返回原文本时是否仍产生物理写入/modify 事件，公开注释未说明，不应依赖它实现无写入冲突取消。
- 保存回显的事件时序、多设备 Sync 冲突文件语义需要桌面原型测试；`TFile.stat.mtime` 只能作诊断信息，不能当可靠锁。

---

## 6. 官方 sample 的当前构建结构与本地安装

来源均固定在官方 sample 提交 `07ceb81d1fb3384af611ebf665a1ec42a7e5926d`：[`package.json`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/package.json)、[`tsconfig.json`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/tsconfig.json)、[`esbuild.config.mjs`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/esbuild.config.mjs)、[`manifest.json`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/manifest.json)、[`versions.json`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/versions.json)、[`README.md`](https://github.com/obsidianmd/obsidian-sample-plugin/blob/07ceb81d1fb3384af611ebf665a1ec42a7e5926d/README.md)。

### 6.1 源树与产物

```text
插件源树根/
├── src/
│   ├── main.ts              # 插件入口；当前 sample 还演示 Modal/命令/ribbon/DOM 注册
│   └── settings.ts
├── esbuild.config.mjs
├── package.json
├── tsconfig.json
├── manifest.json
├── versions.json
├── styles.css
├── version-bump.mjs
└── main.js                  # 本地 build/dev 生成；不是该提交源树中跟踪的文件
```

`package.json`：

- `"main": "main.js"`、`"type": "module"`。
- `dev`: `node esbuild.config.mjs`。
- `build`: `tsc -noEmit -skipLibCheck && node esbuild.config.mjs production`。
- `version`: `node version-bump.mjs && git add manifest.json versions.json`。
- 当前关键 devDependencies：`obsidian: latest`、`typescript: ^5.8.3`、`esbuild: 0.25.5`；README 要求 Node.js 至少 v18。

`esbuild.config.mjs`：

- `entryPoints: ['src/main.ts']`，`bundle: true`，`outfile: 'main.js'`。
- `format: 'cjs'`、`target: 'es2021'`。
- `obsidian`、`electron`、CodeMirror/Lezer 包和 Node builtin modules 均为 external；**不要把 `obsidian` 打进 bundle**。
- 开发模式 inline sourcemap + watch；production 模式 minify、无 sourcemap。

`tsconfig.json`：`module: ESNext`、`target/lib: ES2021`（含 DOM）、`moduleResolution: node`，开启 `strict`、`noImplicitReturns`、`noFallthroughCasesInSwitch`、`noUncheckedIndexedAccess`、`isolatedModules`、`skipLibCheck` 等，include 为 `src/**/*.ts`。

### 6.2 manifest、versions 与 `minAppVersion`

sample 的 manifest 值为 `version: 1.0.0`、`minAppVersion: 1.0.0`、`isDesktopOnly: false`；NewMind 必须改自己的 id/name/version，并把 desktop 字段改为 `true`。

`minAppVersion` 是**最低 Obsidian 版本**，不是 API 包版本，也不应照抄 sample：

- `Vault.process()` 声明 `@since 1.1.0`。
- `Vault.getFileByPath/getFolderByPath()` 声明 `@since 1.5.7`。
- deferred view、`revealLeaf()`、`loadIfDeferred()` 声明 `@since 1.7.2`。

因此若 NewMind 无兼容分支直接依赖 deferred API，最低版本至少应是 **1.7.2**，再在最老支持版本实测；若根本不直接使用这些 API，可按实际最高 `@since` 重新定。不能因为本次调研声明是 1.14.4 就无依据要求所有用户安装 1.14.4。

`versions.json` 是 `插件版本 → 对应 minAppVersion` 的映射，供旧 Obsidian 选择兼容插件版本。官方 [Versions 参考](https://docs.obsidian.md/Reference/Versions) 说明：不必列每次 release，只在 `minAppVersion` 改变时需要更新；sample 当前为：

```json
{
  "1.0.0": "1.0.0"
}
```

### 6.3 本地目录与发布附件

官方 sample README 指定手动安装：

```text
VaultFolder/
└── .obsidian/
    └── plugins/
        └── your-plugin-id/
            ├── manifest.json
            ├── main.js
            └── styles.css
```

`your-plugin-id` 与 manifest `id` 一致。`versions.json` 是仓库/版本兼容元数据，不是上述本地运行三件套之一。发布 GitHub Release 时，官方 README 要求把 `manifest.json`、`main.js`、`styles.css` 作为二进制附件，tag 是不带 `v` 前缀的精确版本号。

开发时使用独立测试 vault；`npm install && npm run dev` 后启用插件。官方 [Build a plugin](https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin) 说明：改 `manifest.json` 后重启 Obsidian，改源码后重载插件；不要拿日常工作 vault 做首次生命周期/冲突实验。

---

## 7. 适合 NewMind v1 的最小架构（不含产品实现）

### 7.1 模块边界

| 模块 | 单一职责 | 明确不做 |
| --- | --- | --- |
| Plugin entry | 注册 view、命令、ribbon、菜单和 workspace/metadata/Vault 事件；所有注册走 Component 清理。 | 不保存 view 全局清单，不在 view creator 做异步副作用。 |
| `NewMindView extends TextFileView` | 文件装载、模型到 SVG 的渲染、编辑后的 `requestSave()`、冲突状态展示。 | 不另写一套常规 `Vault.modify()` 保存。 |
| Document codec | 解析/序列化完整 Markdown；验证严格 marker、唯一 JSON block、JSON/schema；尽可能保留未知 frontmatter 与非目标文本。 | 解析失败时不自动重写；不把正文中的 `newmind:` 当 marker。 |
| Graph model + SVG renderer | 图模型变更和纯渲染；对外发“模型已变”通知。 | 不直接访问 Vault，不在 render 中保存。 |
| Open router | file-open / active-leaf-change / metadata changed 的幂等路由，标记判定与异步陈旧检查。 | 不注册全部 `md`，不 monkey-patch 内建打开逻辑。 |
| File creation service | Modal 收集名称、唯一路径分配、统一初始文档、创建后打开。 | 不在多个 UI 入口复制模板和命名规则。 |
| Change coordinator | Vault modify/delete/rename、dirty/base 文本、冲突态、清理延迟任务。 | 不声称有官方 CAS 或 Sync 冲突解决能力。 |

### 7.2 最小数据流

```text
打开：
普通 markdown 打开 → router 读取严格 marker → setViewState
→ FileView/TextFileView 装载 → setViewData(fullText, clear)
→ codec 校验 → model → SVG

编辑：
SVG 操作 → 更新 model → dirty=true → requestSave()
→ TextFileView.save → getViewData() → codec 输出完整 Markdown

外部变化：
Vault.modify → read/process 协调
→ clean：重新装载；dirty：保留两个版本并显示冲突
```

### 7.3 v1 必须保持的文件与状态不变量

1. 普通 `.md` 永不因插件注册而默认变成 NewMind。
2. 只接受 frontmatter 中布尔 `newmind: true`；无效文件不劫持、不自动修复。
3. 每个图文件序列化后仍只有一个 JSON 代码块，并保留文档 schema version。
4. `getViewData()` 始终返回完整文件；解析失败有原始文本兜底，不返回空文档。
5. 同一视图只有 TextFileView 一条常规保存链；`setViewData()`、render、`clear()` 不触发保存。
6. 所有事件/DOM/timer 可随插件或 view 卸载；异步路由按 leaf/path 防陈旧执行。
7. 重启恢复只保存 leaf/file 与少量视图 UI 状态，不复制图内容。

### 7.4 在实现前最应做的桌面原型验证

1. 公开 `setViewState()` 接线下 `state.file` 的首次装载、同 leaf 导航、历史前进/后退和重启恢复。
2. 同一文件多 pane、popout、embed、快速 A→B→C 打开时不误切、不循环。
3. metadata cache 为空/延迟/更新时，普通 md 始终不被劫持。
4. deferred leaf 在后台恢复时不被误当 `NewMindView`，也不被无谓全部强制装载。
5. 连续编辑 debounce、关闭 leaf、禁用插件、Reload app without saving、进程退出时的实际保存边界。
6. 本插件保存产生的 modify 回显、外部编辑器写入、Sync 到达、dirty 冲突、rename/delete 竞态。
7. 唯一文件名并发创建与同名文件夹已存在的情况。
8. 声称支持的最低 `minAppVersion` 上执行完整冒烟测试。

---

## 8. 明确未由公开资料证明的事项

- 复合扩展名注册 `.newmind.md` 的支持与优先级。
- `file-open` 前的取消机制；相反，公开签名确认没有 cancel 参数。
- `FileView` 序列化 state 的逐字段协议（包括 `file` 键）在本次公开参考中没有展开；必须原型验证。
- metadata cache 在首次 `file-open` 时必然已就绪。
- `TextFileView` 自动外部冲突解决、保存重试策略、公开 dirty/CAS API。
- `Vault.process()` 返回未改文本时是否完全跳过物理写入。
- 官方 `obsidian-sample-plugin` 当前演示的是基础 Plugin/Modal/DOM，并未提供可直接照抄的 `TextFileView` 示例；本文生命周期签名均来自官方 `@public` 声明，而非伪称 sample 已覆盖。

这些未知项不妨碍 v1 采用保守架构，但意味着“路由/重启/冲突”必须有桌面原型验收，不能仅靠 TypeScript 编译通过就视为完成。
