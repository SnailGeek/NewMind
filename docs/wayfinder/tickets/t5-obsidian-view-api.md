# T5 · Obsidian 自定义图视图与持久化 API

- 状态：closed
- 认领：lead
- 类型：wayfinder:research（AFK，只读研究）
- 阻塞：T3 已关闭

## Question

NewMind 使用「一张图 = 一个带 `newmind: true` frontmatter 的专用 `.md`」，需要确认 Obsidian 当前公开 API 的准确用法：自定义 TextFileView 生命周期与保存、只把标记文件打开为图视图而不劫持普通 Markdown、命令/文件菜单/视图状态、外部修改防护、桌面插件构建与发布产物。结论必须来自 Obsidian 官方文档、官方 API 类型声明或官方示例插件，并标注版本与不确定点。

## Resolution

已完成，详见 [obsidian-custom-view-api.md](../../research/obsidian-custom-view-api.md)（调研日期 2026-11-25；`obsidian@1.14.4` 官方声明、官方开发者文档、官方 sample 提交 `07ceb81d1fb3384af611ebf665a1ec42a7e5926d`）。

- 采用 `TextFileView`：编辑后 `requestSave()`（2 秒 debounce），立即落盘用 `await save()`；常规路径不再并行 `Vault.modify()`。`getViewData()` 返回完整 Markdown，坏文件保留原文并显示错误。
- 只用 `registerView()`，**不**注册全部 `md`。默认普通 Markdown 打开，`file-open` 后严格检查 frontmatter 布尔 `newmind: true`，确认后才 `setViewState()`；按 view type/path 防循环，异步后复查 leaf/path。复合扩展注册支持未获官方证明。
- `file-open` 无 leaf/cancel 参数，不能打开前 veto；多 pane/popout/embed、cache 延迟和 `FileView` 的 `state.file` 装载协议列为桌面原型验证项。`ViewState.state` 已证实序列化到 workspace layout，保留 `FileView` 父类状态并处理 deferred leaves。
- 命令/ribbon/文件与文件夹菜单、Modal、SVG helper、Vault/TFile/TFolder 均已给出准确公开签名。当前无通用 `Vault.getAvailablePath()`，唯一文件名用候选枚举 + `Vault.create()` 已存在即抛错来兜底竞态。
- 外部修改用 `Vault.modify` 检测、`Vault.read()` 取当前文本；独立读改写优先 `Vault.process()`。公开层没有冲突专用事件、修改来源或 CAS 保存；dirty 时保留磁盘/内存两个版本，不静默覆盖。
- 构建沿用官方 sample：TypeScript → esbuild CommonJS `main.js`，`obsidian` external；本地安装为插件目录内 `main.js`、`manifest.json`、`styles.css`，NewMind 设置 `isDesktopOnly: true`。若直接使用 deferred API，`minAppVersion` 至少按 `1.7.2` 验证，而非照抄 sample。
