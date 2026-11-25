# NewMind 专用 Markdown 图视图：Obsidian 公开 API 结论

## 来源与版本

- 本地安装的官方类型包 [`obsidian@1.14.4`](https://github.com/obsidianmd/obsidian-api)，尤其是 `obsidian.d.ts` 的 `TextFileView`、`Plugin`、`Workspace`、`WorkspaceLeaf`、`Vault`、`ViewState`。
- 官方 [Custom views 文档](https://docs.obsidian.md/Plugins/User+interface/Custom+views)。
- 官方示例插件的 [`manifest.json`](https://raw.githubusercontent.com/obsidianmd/obsidian-sample-plugin/master/manifest.json) 与 [`esbuild.config.mjs`](https://raw.githubusercontent.com/obsidianmd/obsidian-sample-plugin/master/esbuild.config.mjs)。

本结论只使用公开 API。后台研究代理因额度错误退出，未提供结论；以下由 lead 直接核对上述一手来源。

## 已确认的 API 路径

### 自定义视图

- `Plugin.registerView(type, viewCreator)` 注册视图，`TextFileView` 提供文件加载和保存生命周期。
- 必须实现 `getViewType()`、`getDisplayText()`、`getViewData(): string`、`setViewData(data, clear)`、`clear()`；文件变化时调用公开的 `requestSave()`，其默认 debounce 为 2 秒。
- `WorkspaceLeaf.setViewState({ type, state: { file: file.path }, active: true })` 可把已有 leaf 切到 NewMind 并保留文件状态；`ViewState.state` 会序列化到 workspace，支持重启恢复。

### 只接管带标记的 `.md`

- 不调用 `registerExtensions(['md'], ...)`：该 API 按扩展注册，会接管所有普通 Markdown，违反需求。
- 在 `Workspace.on('file-open')` 和 `onLayoutReady` 补检当前文件。优先读 `metadataCache.getFileCache(file)?.frontmatter?.newmind === true`；元数据未就绪时用 `Vault.read(file)` 检查文件头。
- 异步检查后必须确认捕获的 leaf 仍显示同一个文件，再 `setViewState`，避免快速切换文件时切错 leaf。已经处于 NewMind 视图时直接返回，避免循环。
- 非 `newmind: true` 的 Markdown 完全走 Obsidian 原视图。文件菜单仍提供显式「以 NewMind 打开」入口，便于显示损坏文件的错误原因。

### 持久化与外部修改保护

- `TextFileView.getViewData()` 返回当前规范序列化文本；解析失败时保留原始 `data`，进入只读错误视图，不能保存覆盖。
- `Vault.process(file, fn)` 官方定义为 atomic read-modify-save。实现保存时在同步回调中比较磁盘文本和本视图最后一次加载/成功保存的文本；不一致则抛错，不返回新内容，从而避免静默覆盖外部修改。
- 保存成功后更新磁盘基线。冲突后保留内存图和未保存文本，提供重新加载入口；未经用户处理不得反复覆盖。
- 「读—比较—写」必须放进同一个 `Vault.process` 回调，不能拆成 `await Vault.read()` 后再 `Vault.modify()`，否则会留下应用内竞态窗口。
- 覆盖公开 `save(clear?)` 来加入上述保护属于本项目的实现决策，不是 Obsidian 官方提供的完整冲突处理示例；需要通过类型检查和真实 Obsidian 集成验收确认 `requestSave`/关闭生命周期均走到该实现。

### 新建、命令与菜单

- `Vault.create(path, data)` 创建专用文件，再用当前 leaf 的 `setViewState` 打开。
- `Workspace.on('file-menu')` + `Menu.addItem` 添加上下文入口；`Plugin.addCommand` 添加命令面板入口；`Platform.isMacOS` 用于 Cmd/Ctrl 抽象。
- 用 `Component.registerEvent` / `registerDomEvent` 注册事件，让插件和视图卸载时自动清理。

## 构建与安装产物

- 沿用官方示例：esbuild bundle 为 **CommonJS**，`obsidian`、`electron` 和 Node 内置模块 external，生产构建不内联 sourcemap。
- 安装包至少包含 `main.js`、`manifest.json`、`styles.css`；`manifest.json` 中 `isDesktopOnly: true`。
- `Vault.process` 标注 `@since 1.1.0`，因此 `minAppVersion` 不低于 `1.1.0`。开发依赖使用当前官方类型包 1.14.4，不等于声明只兼容 1.14.4。

## 实现结论

采用「`registerView` + file-open 标记检测 + `TextFileView` + `Vault.process` 冲突保护」。普通 Markdown 不按扩展接管，坏文件只读，外部修改不静默覆盖；渲染和编辑逻辑不进入 API adapter 以外的模块。