# Obsidian MarkdownRenderer：Modal / 自定义视图中的 Markdown 渲染调研

- 调研日期：2026-12-26
- 范围：Windows 桌面版 Obsidian；插件在 `Modal` 或自定义 view 中把 Markdown 字符串渲染到普通 DOM 容器，并考虑链接、嵌入与实时预览。
- 版本基线：仓库安装的 `obsidian` 类型包为 **1.14.4**（[package.json:3](../../node_modules/obsidian/package.json#L3)）；调研时上游 `obsidian-api` master 已是 **1.16.0**（提交 `43e98ace`，[package.json:3](https://github.com/obsidianmd/obsidian-api/blob/43e98aceb4a4c619ad1f44c634ee2ce43d9a73f9/package.json#L3)）。本机实际运行的桌面版是 **1.15.1**（ASAR 内 `package.json`）。
- 一手来源基线：[安装的 `obsidian.d.ts`](../../node_modules/obsidian/obsidian.d.ts)、[上游 `obsidian-api`](https://github.com/obsidianmd/obsidian-api/blob/43e98aceb4a4c619ad1f44c634ee2ce43d9a73f9/obsidian.d.ts)、[官方开发者文档](https://docs.obsidian.md/Reference/TypeScript+API/MarkdownRenderer/render)、[官方帮助](https://help.obsidian.md/Linking+notes+and+files/Internal+links)、[官方 eslint-plugin issue](https://github.com/obsidianmd/eslint-plugin/issues/25) 与 Obsidian 官方论坛的一手讨论。
- 标记约定：**已证实**＝公开类型声明、官方文档或实际运行实现直接显示；**建议**＝由这些事实得出的 NewMind 设计；**未知/需原型**＝公开材料没有保证，必须实测。
- 运行时证据记法：`[R:485]` 表示本机 `G:\program\Obsidian\resources\obsidian.asar`（版本 1.15.1）内的 `app.js` 第 485 行，`[M:41]` 表示同归档内 `main.js` 第 41 行。该归档是应用实现，**不是公开 API 契约**，只用于验证当时行为。

## 结论摘要

| 问题 | 结论 | 等级 |
| --- | --- | --- |
| 两个静态 API 怎么选 | 用 `MarkdownRenderer.render(app, …)`；`renderMarkdown(…)` 已弃用，且本机实现会传 `app = null`，不会加载嵌入。 | 已证实 |
| Modal 能否当 Component | 不能。`Modal` 不是、也不继承 `Component`。传入的 `Component` 要有明确生命周期：渲染前 `load()`，关闭时 `unload()`；单独 `empty()` 不够。 | 已证实 |
| `sourcePath` 传什么 | 传包含这段 Markdown 的 vault 相对规范路径；NewMind 的图文件在 `folder/图.md` 时应传这个 `TFile.path`，不是 `TFile` 对象，也不是目录。 | 已证实 / 建议 |
| 内部链接点击 | 静态渲染只生成 `a.internal-link`，不会给任意 modal 注册核心点击/悬停处理器；应自行用 `workspace.openLinkText(...)` 接管。外部链接保留 `target="_blank"`，桌面版走系统浏览器。 | 已证实 / 建议 |
| 不可信 Markdown | 运行时会经过 DOMPurify 包装，但公开文档没有给出 `MarkdownRenderer` 的威胁模型或安全承诺，且该 sanitizer 允许 `iframe` 与未知协议；不能把它当沙箱。 | 已证实（实现）/ 未知（契约） |
| 输入时实时重渲染 | 方法是异步的、**追加**而不是替换；必须 debounce、避免并发写同一容器，并管理每轮产生的子 Component。官方没有给出渲染器的性能指标。 | 已证实（签名/实现）/ 建议（策略） |

---

## 1. 公开签名与取舍

安装的 1.14.4 与上游 master 的签名一致（[安装 d.ts:6060–6079](../../node_modules/obsidian/obsidian.d.ts#L6060-L6079)、[上游 master](https://github.com/obsidianmd/obsidian-api/blob/43e98aceb4a4c619ad1f44c634ee2ce43d9a73f9/obsidian.d.ts#L6076-L6090)）：

```ts
static renderMarkdown(
  markdown: string, el: HTMLElement, sourcePath: string, component: Component
): Promise<void>;

static render(
  app: App, markdown: string, el: HTMLElement, sourcePath: string, component: Component
): Promise<void>;
```

- **已证实：** 两者都把 Markdown **追加**到 `el`；`sourcePath` 是“this Markdown file”的规范化路径，用于解析相对内部链接；`component` 是“管理被渲染子组件生命周期”的父组件。据公开类型注释，`renderMarkdown` 自 0.10.6 起标注 `@deprecated - use MarkdownRenderer.render`；官方 API 页也显示同样警告（[docs: renderMarkdown](https://docs.obsidian.md/Reference/TypeScript+API/MarkdownRenderer/renderMarkdown)、[安装 d.ts:6070–6079](../../node_modules/obsidian/obsidian.d.ts#L6070-L6079)）。上游 master 到 1.16.0 仍保持这个弃用关系。
- **已证实（运行时）：** 1.15.1 的 `renderMarkdown` 实现是 `render(null, markdown, el, sourcePath, component)`。`render` 只有在 `app && component` 都存在时才遍历 `.internal-embed` 并加载内容；因此用旧的 `renderMarkdown` 不会初始化嵌入（[R:485]）。这一差别没有写在 d.ts 的注释里。
- **建议：** NewMind 一律使用 `MarkdownRenderer.render(this.app, markdown, el, sourcePath, component)`，不要保留 `renderMarkdown` 兼容分支。

## 2. `Modal` 不是 `Component`：子组件生命周期要自己管

- **已证实：** 安装的 `Component` 提供 `load()` / `unload()` / `addChild()` / `removeChild()` / `registerEvent()` / `registerDomEvent()` 等成员（[安装 d.ts:2983–3084](../../node_modules/obsidian/obsidian.d.ts#L2983-L3084)）；`Modal implements HistoryHandler`，没有继承 `Component`，也没有这些方法（[安装 d.ts:6540–6640](../../node_modules/obsidian/obsidian.d.ts#L6540-L6640)）。1.15.1 运行时同样把 `Modal` 定义为普通类（[R:245]），而 `Component` 单独实现（[R:243]）。上游 master 仍是 `Modal implements HistoryHandler`。
- **已证实（官方指南）：** `MarkdownRenderer.render` 的 `component` 告知渲染器谁“拥有”这次渲染上下文，父组件卸载时会清理渲染器资源；创建一个只传给 API 却从不卸载的 `Component` 是文档明确指出的常见内存泄漏（[官方生命周期指南 § Passing Components](https://docs.obsidian.md/Plugins/Guides/Manage+plugin+lifecycle)；原文[第 222–248 行](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Guides/Manage%20plugin%20lifecycle.md#L222-L248)）。官方 eslint-plugin 也把“不要把长期存活的 plugin 当一次性 render 的 component”列为规则，并说明渲染会给 DOM 加监听器、监听器依赖 component 的 `onunload` 清理（[eslint-plugin#25](https://github.com/obsidianmd/eslint-plugin/issues/25)）。
- **已证实（运行时）：** 父 `Component` 已 load 时，`addChild(child)` 会立即 `child.load()`；父组件未 load 时只把 child 放进列表（[R:243]）。渲染嵌入时使用传入组件的 `addChild`（[R:485]）。所以应在开始渲染前加载拥有者，而不是等渲染结束。
- **建议模式（示意，省略成员声明）：**

```ts
class NoteModal extends Modal {
  private preview = new Component();

  onOpen() {
    this.preview.load();
    void MarkdownRenderer.render(
      this.app, markdown, this.previewEl, this.sourcePath, this.preview,
    );
  }

  onClose() {
    this.preview.unload();   // 先解除监听器、卸载 embed/后处理子组件
    this.contentEl.empty();
  }
}
```

  `Modal` 本身没有 `addChild`，不要写 `this.addChild(this.preview)`。官方生命周期指南里也有 `MyModal` 持有独立 `Component`、`onClose()` 调 `component.unload()` 的示例（[第 345–369 行](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Guides/Manage%20plugin%20lifecycle.md#L345-L369)）。
- **建议：** `Component` 是每轮渲染的清理单位，不只是“弹窗构造器里 new 一次”的占位对象。若同一弹窗会多次调用 `render`，见 §6 的替换策略。

## 3. `sourcePath` 如何参与解析

**已证实：** `sourcePath` 的类型注释把它定义为包含链接的 Markdown 文件的**规范化路径**，供相对内部链接解析（[安装 d.ts:6073–6075](../../node_modules/obsidian/obsidian.d.ts#L6073-L6075)）；`MetadataCache.getFirstLinkpathDest(linkpath, sourcePath)` 也说明 `sourcePath` 用于 relative links（[安装 d.ts:6448–6460](../../node_modules/obsidian/obsidian.d.ts#L6448-L6460)）。官方帮助说明文件夹路径从 vault 根开始、使用正斜杠，即使 Windows 也是（[Internal links:28](https://github.com/obsidianmd/obsidian-help/blob/master/en/Linking%20notes%20and%20files/Internal%20links.md#L28)）；`normalizePath` 会把反向斜杠、重复斜杠、首尾斜杠统一（[安装 d.ts:6708–6721](../../node_modules/obsidian/obsidian.d.ts#L6708-L6721)）。

**建议：** 对 NewMind，图文件是 `folder/图.md`（一个真实 vault `.md` 文件）时，直接传 `file.path`，即字符串 `"folder/图.md"`。所有渲染与 `openLinkText` 使用同一路径，不要传 `TFile`、目录、`file.basename` 或带 `app://` 的资源 URL。Markdown 不在任何文件里时才传 `""`（官方指南的示例就是空字符串），此时没有相对目录上下文。

1.15.1 的 `getLinkpathDest` 实现（[R:442]）解释了几种写法的差别：

| Markdown 写法 | 使用 `sourcePath` 的行为 |
| --- | --- |
| `[[图]]` / `[[图.md]]` | 先按名称在全 vault 查候选；唯一候选时直接命中。存在同名文件时，`sourcePath` 所在目录/子树下的候选排在前面（运行时实现）。 |
| `[[./图]]`、`[[../附件/a.png]]` | 以 `sourcePath` 的目录为基准，逐个吃掉 `./`、`../` 后按精确路径解析；不应退回到“全库同名文件”。 |
| `[[folder/图]]` | 从 vault 根解释的完整链接路径；没有同名歧义时源文件位置不改变结果。 |
| `![[图]]`、`![[./图]]`、`![[folder/图]]` | 与对应内部链接共用同一个 `sourcePath` 解析；笔记、图片、PDF 等都先走链接解析（[R:485]、[R:539]；官方 [Embed files](https://help.obsidian.md/Linking+notes+and+files/Embed+files)）。 |
| `[标签](图.md)`、`[标签](./图.md)` | Markdown 链接会被转换成内部链接/内部嵌入，再由同一解析器处理（[R:76]）。不是指向 vault 的普通外链才会保留成 `external-link`。 |

- **已证实（运行时）：** 嵌入的笔记加载时，会用被嵌入文件自己的 `file.path` 作为下一层 Markdown 的 `sourcePath`。因此 `A` 嵌入 `folder/B.md` 后，`B` 里的 `[[./图]]` 相对于 `folder/`，不是相对于 `A`（[R:485] 的 `loadFile` 路径）。
- **未知/需原型：** 标题/块子路径、别名、同名文件优先级以及“新建未解析链接”的精确排序，不是公开 API 的稳定承诺；需要在自己的 vault 布局中做回归用例。

## 4. 生成的 HTML 与点击行为

**已证实（运行时）：** 静态渲染把 Markdown 转成 HTML 后追加到 `el`。稳定的结构钩子如下；不要断言完整嵌套 DOM 或全部属性是 API 契约：

| 输入类型 | 运行时生成的形态（示意） |
| --- | --- |
| 带别名的内部 wikilink | `<a class="internal-link" href="folder/图" data-href="folder/图" target="_blank" rel="noopener nofollow">别名</a>`。`href` 与 `data-href` 是解析前的规范化 linktext；别名可出现 `aria-label`、`data-tooltip-position`（[R:71]）。 |
| 外部链接 `[站点](https://example.com)` | `<a class="external-link" href="https://example.com" target="_blank" rel="noopener nofollow">站点</a>`（[R:81]）。 |
| 嵌入 `![[folder/图]]` | 约占位形态 `<span class="internal-embed" src="folder/图" alt="图">…</span>`；加载后加 `is-loaded`，笔记嵌入加 `markdown-embed inline-embed`，内部有 `.markdown-embed-content > .markdown-preview-view.markdown-rendered`（[R:71]、[R:485]、[R:539]）。图片嵌入加 `image-embed`。 |
| Markdown 链接/图片 | 指向 vault 的链接被转成 `internal-link` / `internal-embed` 后按上两行处理；外部图片仍用 `src`（[R:76]、[R:81]）。 |

补充：1.15.1 的 sanitizer 会在 `afterSanitizeAttributes` 给所有 `<a>` 补 `target="_blank"`，没有 `rel` 时补 `rel="noopener nofollow"`（[R:237]）；所以内链的外部属性并非渲染器为内部链接专门设置，而是 sanitize 阶段统一加上。

### 点击：核心不会自动接管 modal 里的普通容器

- **已证实（运行时）：** `MarkdownRenderer.render` 静态方法本身不调用 `MarkdownPreviewRenderer.registerDomEvents`。该注册只在 `MarkdownPreviewView` 的预览 sizer、嵌入笔记的 `.markdown-preview-view`、以及编辑器 DOM 上进行；委托处理器还会用 `belongsToMe()` 判断目标必须在注册容器内，遇到 `.markdown-preview-view` 或 `.bases-view` 就停止向上认领（[R:484]、[R:485]）。所以直接渲染在 `Modal.contentEl` 或自定义 view 根节点里的 `a.internal-link` 没有核心点击/悬停处理器。
- **社区一手证据：** 同一段 Markdown 在普通笔记中可点、悬停可预览；用 `MarkdownRenderer.render` 放进自定义 view 后 HTML 相同却不可点（[主题 90169](https://forum.obsidian.md/t/internal-links-dont-work-in-custom-view/90169/1)），回复给出的修复正是给 `.internal-link` 绑定点击并调用 `workspace.openLinkText`（[主题 90169/3](https://forum.obsidian.md/t/internal-links-dont-work-in-custom-view/90169/3)）。Modal 场景也有同样报告（[主题 88868/13–14](https://forum.obsidian.md/t/two-ways-to-render-content-of-a-modal/88868/13)）；最近的补充指出悬浮预览也不会自动出现（[主题 111255](https://forum.obsidian.md/t/markdownrenderer-render-wikilinks-arent-clickable-in-live-preview/111255/1)）。
- **建议：** 对 NewMind 直接渲染到 modal 的内容，显式处理 `.internal-link`：优先读取 `data-href`、退回 `href`，阻止默认跳转，再调用 `app.workspace.openLinkText(linktext, sourcePath, Keymap.isModEvent(evt))`。通过 `component.registerDomEvent(containerEl, ...)` 注册，随 component 卸载而清理，不要每次 render 重复绑定。

```ts
component.registerDomEvent(container, "click", (evt) => {
  const a = (evt.target as Element | null)?.closest("a.internal-link");
  if (!(a instanceof HTMLAnchorElement)) return;
  const linktext = a.getAttribute("data-href") ?? a.getAttribute("href");
  if (!linktext) return;
  evt.preventDefault();
  void app.workspace.openLinkText(linktext, sourcePath, Keymap.isModEvent(evt));
});
```

  `openLinkText` 的公开签名是 `openLinkText(linktext, sourcePath, newLeaf?, openViewState?) => Promise<void>`（[安装 d.ts:10851–10860](../../node_modules/obsidian/obsidian.d.ts#L10851-L10860)），修饰键到打开方式的转换由公开的 `Keymap.isModEvent` 提供（[安装 d.ts:5487](../../node_modules/obsidian/obsidian.d.ts#L5487)）。如需中键、右键菜单、悬浮预览，要另加 `auxclick`/`contextmenu`/`mouseover` 并触发相应 workspace 事件；不要调用运行时上未公开的 `(workspace as any).handleLinkContextMenu`。
- **外部链接：** **已证实（运行时 + 社区报告）**，外部锚点保留 `target="_blank"` 与 `rel`，桌面主进程会处理新窗口并打开 http/https 地址（[M:41]）；论坛报告 modal 中 web 外链可直接打开（[主题 88868/14](https://forum.obsidian.md/t/two-ways-to-render-content-of-a-modal/88868/14)）。**建议**只接管 `.internal-link`，把外链交给默认机制；需要统一浏览器窗口策略时再显式拦截 `.external-link`。
- **嵌入的点击：** **已证实（运行时）**，笔记嵌入会自建 `.markdown-preview-view` 并注册自己的链接处理器（[R:485]、[R:484]），所以嵌入笔记里的内部链接能正常点击；模态框外层直接渲染的链接仍然不能。图片嵌入的 `image-embed` 不注册“点击打开笔记”的处理器（[R:539]）。不要用“嵌入了所以能点”概括所有附件类型。
- **未知/需原型：** 点击 deep link、展开/折叠、checkbox 等交互在普通容器中的行为不完全由公开 API 声明；以上代码只保证内链导航，不保证完整的阅读视图交互。

## 5. 安全与 sanitization

- **已证实（运行时）：** 1.15.1 的 `render` 在追加前调用 `sanitizeHTMLToDom` 包装函数；底层是 DOMPurify，并使用 `ALLOW_UNKNOWN_PROTOCOLS: true`、`RETURN_DOM_FRAGMENT: true`、`FORBID_TAGS: ["style"]`、`ADD_TAGS: ["iframe"]`、`ADD_ATTR: ["frameborder", "allowfullscreen", "allow", "sandbox", "data-tooltip-position"]` 等配置（[R:485]、[R:237]）。因此原始 HTML/嵌入并非直接 `innerHTML` 插入，但 `iframe`、未知协议、外部资源并未被一刀切禁止。
- **已证实（公开文档）：** `sanitizeHTMLToDom(html: string): DocumentFragment` 是公开函数（[安装 d.ts:7998–8003](../../node_modules/obsidian/obsidian.d.ts#L7998-L8003)），但官方参考页只有签名，没有 allowlist 或威胁模型说明（[sanitizeHTMLToDom 文档](https://docs.obsidian.md/Reference/TypeScript+API/sanitizeHTMLToDom)）。本次在官方开发者文档和 MarkdownRenderer 参考页中没有找到“不可信 Markdown 可安全传给 render”的承诺或 XSS 说明。
- **建议：** 把 `render` 当作“渲染完整的 Obsidian 内容”，不是隔离不可信输入的沙箱。对来源不可信的内容，若不需要嵌入/外部 iframe，应先限制或剥离原始 HTML、`iframe` 和 `![[…]]` 嵌入，再交给 renderer；不要自行拼 HTML 或使用 `innerHTML`/`insertAdjacentHTML` 绕过 sanitizer。官方插件安全指南也明确警告用用户输入拼 `innerHTML` 的风险（[Plugin guidelines § Security](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Releasing/Plugin%20guidelines.md#L79-L85)）。
- **未知/需原型：** 当前 sanitizer 的完整 URL scheme 黑名单、对 iframe/嵌入造成的网络请求与本地 vault 文件读取边界、以及未来版本是否收紧，都没有公开契约；需要按产品威胁模型测试。`openLinkText` 在运行时还可能为尚未存在的内部链接创建新笔记（[R:271]），不要对不可信文本自动触发链接打开。

## 6. 输入时实时重渲染与性能

- **已证实：** `render` 返回 `Promise<void>`（公开签名）；运行时先同步解析并把基础 HTML **append** 到 `el`，然后收集 postprocessor 的 Promise 与嵌入的 `loadFile()` Promise，最终 `Promise.all` 后才 resolve（[R:485]）。它不会清空 `el`，也不接受取消/Abort 参数。
- **建议（并发安全）：** 不要在 `textarea` 的每个 `input` 上无条件并发调用。`el.empty()` 只能清 DOM，不能取消上一轮仍在 await 的 postprocessor/嵌入；旧调用完成后可能把内容写进已经被新内容占据（或已清空）的容器。采用“防抖 + 单飞、latest-wins”的队列：渲染期间只记下最新文本，结束后若仍有新文本再渲染一次；或者每轮渲染到独立 staging 容器，仅当 generation 仍是当前值时才替换展示。
- **建议（Component 轮换）：** 运行时每次 render 会把嵌入/后处理子组件通过 `component.addChild(...)` 挂到传入的 Component；`el.empty()` 不会把这些子组件从 owner 卸载。实时预览若一直复用一个 modal 级 Component，旧子组件会累积（[R:485]、[R:243]）。每轮创建新的 `Component` 并 `load()`，替换旧轮时 `unload()` 旧 Component；或在最小实现里串行渲染，在每次重渲染前先卸载旧 Component 再清空容器。弹窗关闭时还要取消待执行的防抖回调并卸载当前 Component。
- **已证实（官方的一般性指导）：** 官方 Settings 指南在批量刷新 UI 的例子中使用 `debounce(..., 200, true)`，并建议对突发事件做防抖，避免每个事件触发一次重渲染（[Settings 指南](https://docs.obsidian.md/Plugins/User+interface/Settings)）；`debounce` 是公开工具（[安装 d.ts:3451](../../node_modules/obsidian/obsidian.d.ts#L3451)）。官方[加载优化指南](https://docs.obsidian.md/Plugins/Guides/Optimize+plugin+load+time)只给出“不要在 `onload` 里做昂贵工作”的一般原则，**没有**给出 MarkdownRenderer 的耗时预算或按字数/嵌入数量的指标。
- **未知/需原型：** 具体 debounce 时长（可用 150–250 ms 作为起点，这不是官方指标）以及含大量嵌入、代码块、数学公式时每轮渲染的成本；应在目标机器上用真实备注尺寸测量。纯编辑时不建议为每一击键重建整套预览；至少防抖、隐藏/不可见时暂停，并避免把渲染安排在 `onload` 或高频 vault 事件回调里同步执行。

## 对 NewMind 的落地结论

- 备注弹窗和自定义视图统一调用 `MarkdownRenderer.render(app, markdown, el, sourcePath, component)`；`sourcePath` 传当前图文件 `TFile.path`（例如 `folder/图.md`），不要传 XMind note 的虚拟路径。
- 静态预览在 modal `onOpen` 创建/加载专有 `Component`，`onClose` 卸载；对实时预览，按 §6 做防抖和单飞，并在每轮替换 Component，避免子组件积累与异步串写。
- 在自建容器上用该 Component 注册 `.internal-link` 的点击处理，调用公开 `workspace.openLinkText(...)`；外部链接和嵌入内容不要一并拦截。链接处理与渲染共用同一个 `sourcePath`。
- 不需要第二套 Markdown 解析器；若未来要支持“不可信来源”的备注，再单独加输入过滤/沙箱策略，不能只依赖 renderer 的 sanitizer。

## 来源索引

- 类型与版本：[本地 obsidian 1.14.4](https://registry.npmjs.org/obsidian/-/obsidian-1.14.4.tgz)、[安装 d.ts](../../node_modules/obsidian/obsidian.d.ts)、[上游 master（1.16.0，提交 43e98ace）](https://github.com/obsidianmd/obsidian-api/blob/43e98aceb4a4c619ad1f44c634ee2ce43d9a73f9/obsidian.d.ts)、[上游 package.json](https://github.com/obsidianmd/obsidian-api/blob/43e98aceb4a4c619ad1f44c634ee2ce43d9a73f9/package.json)。
- 官方开发者文档：[MarkdownRenderer.render](https://docs.obsidian.md/Reference/TypeScript+API/MarkdownRenderer/render)、[renderMarkdown（已弃用）](https://docs.obsidian.md/Reference/TypeScript+API/MarkdownRenderer/renderMarkdown)、[Component](https://docs.obsidian.md/Reference/TypeScript+API/Component)、[Modal](https://docs.obsidian.md/Reference/TypeScript+API/Modal)、[Workspace.openLinkText](https://docs.obsidian.md/Reference/TypeScript+API/Workspace/openLinkText)、[Manage plugin lifecycle](https://docs.obsidian.md/Plugins/Guides/Manage+plugin+lifecycle)、[Plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines)、[sanitizeHTMLToDom](https://docs.obsidian.md/Reference/TypeScript+API/sanitizeHTMLToDom)、[Settings](https://docs.obsidian.md/Plugins/User+interface/Settings)。
- 官方帮助：[Internal links](https://help.obsidian.md/Linking+notes+and+files/Internal+links)、[Embed files](https://help.obsidian.md/Linking+notes+and+files/Embed+files)。
- 官方/社区问题记录：[eslint-plugin#25（component 生命周期）](https://github.com/obsidianmd/eslint-plugin/issues/25)、[forum 90169（自定义 view 内部链接不可点）](https://forum.obsidian.md/t/internal-links-dont-work-in-custom-view/90169)、[forum 88868（modal 渲染与链接）](https://forum.obsidian.md/t/two-ways-to-render-content-of-a-modal/88868)、[forum 111255（MarkdownRenderer 的 wikilinks 点击）](https://forum.obsidian.md/t/markdownrenderer-render-wikilinks-arent-clickable-in-live-preview/111255)。
- 运行时：本机 Obsidian 1.15.1 的 `G:\program\Obsidian\resources\obsidian.asar`（`app.js` / `main.js`）；行号见文中 `[R:…]` / `[M:…]`。
