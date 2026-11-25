# T6 · 文档模型与文件格式实现

- 状态：closed
- 认领：lead
- 类型：wayfinder:task（AFK，执行已确认决策）
- 阻塞：T3 已关闭

## Task

按 `docs/file-format-v1.md` 实现纯 TypeScript 文档模型、严格 Markdown/JSON/schema 解析、规范序列化、稳定 ID、树编辑命令、单选与撤销重做。模块不得依赖 Obsidian 或 DOM；通过公开 interface 测试增删改、调序、折叠保留子树、备注、软换行、损坏文件拒绝和未知字段/版本保护。

## Resolution

已实现 `src/model/document.ts`、`src/model/file-format.ts`、`src/model/chart-store.ts`。严格 allowlist/version/唯一 ID 校验；换行统一 LF；备注空串省略；规范序列化只输出插件拥有的专用文件。ChartStore 支持单选、方向导航、增删、插父、调序、折叠、文本/备注及 100 步撤销重做，所有编辑通过命令完成。`tests/file-format.test.ts` 与 `tests/chart-store.test.ts` 共 21 项测试通过，`npx tsc --noEmit` 通过。
