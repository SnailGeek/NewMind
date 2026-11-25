# T7 · Obsidian 插件骨架与文件视图

- 状态：closed
- 认领：lead
- 类型：wayfinder:task（AFK，执行已确认决策）
- 阻塞：T5、T6

## Task

建立官方推荐的 TypeScript/esbuild 插件骨架，实现 NewMind 自定义图视图、专用 Markdown 读取与安全保存、命令面板/ribbon/文件菜单的新建和打开、重启后的视图恢复。普通 Markdown 不得被劫持；损坏或高版本文件不得被覆盖。桌面端 manifest 与安装产物齐全。

## Resolution

已实现 `src/main.ts`、`src/view/newmind-view.ts`、`manifest.json`、`styles.css` 与 `esbuild.config.mjs`。视图基于 `TextFileView`：`getViewData` 规范序列化整个专用文件，`save()` 用 `Vault.process` 比较磁盘文本与基线，冲突时保留磁盘内容并回滚内存、显示 banner（可覆盖 / 重新载入），不静默写坏文件。冲突判定以「最近一次读到的磁盘原文」逐字比较，而不是与待写内容做语义比较——后者会把本地编辑误判成外部修改，也会让 JSON 块外追加的文字被静默覆盖。自动打开只在 frontmatter `newmind: true` 命中时把**当前显示该文件的 Markdown 叶子**换成图视图（`findMarkdownLeaf`，优先最近叶子），不使用 `registerExtensions(['md'])`，普通 Markdown 不受影响；`switchingView` 防重入。命令面板 3 条命令 + ribbon + 文件右键菜单；启动 `onLayoutReady` 补检活动文件。坏文件与高版本文件只读展示错误面板，不写盘。
