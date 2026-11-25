# T5 · Obsidian 自定义图视图与持久化 API

- 状态：closed
- 认领：lead
- 类型：wayfinder:research（AFK，只读研究）
- 阻塞：T3 已关闭

## Question

NewMind 使用「一张图 = 一个带 `newmind: true` frontmatter 的专用 `.md`」，需要确认 Obsidian 当前公开 API 的准确用法：自定义 TextFileView 生命周期与保存、只把标记文件打开为图视图而不劫持普通 Markdown、命令/文件菜单/视图状态、外部修改防护、桌面插件构建与发布产物。结论必须来自 Obsidian 官方文档、官方 API 类型声明或官方示例插件，并标注版本与不确定点。

## Resolution

采用 `registerView` + `file-open` 标记检测 + `TextFileView` + `Vault.process` 原子比较写回。不得用 `registerExtensions(['md'], ...)` 劫持普通 Markdown；坏文件只读；磁盘基线变化时拒绝覆盖并保留内存状态。构建沿用官方示例的 CommonJS bundle，安装产物为 `main.js`、`manifest.json`、`styles.css`。详见 `docs/research/obsidian-view-api.md`，结论来自 obsidian 1.14.4 官方类型声明、官方文档和示例插件。
