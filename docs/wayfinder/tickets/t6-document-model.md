# T6 · 文档模型与文件格式实现

- 状态：in progress
- 认领：lead
- 类型：wayfinder:task（AFK，执行已确认决策）
- 阻塞：T3 已关闭

## Task

按 `docs/file-format-v1.md` 实现纯 TypeScript 文档模型、严格 Markdown/JSON/schema 解析、规范序列化、稳定 ID、树编辑命令、单选与撤销重做。模块不得依赖 Obsidian 或 DOM；通过公开 interface 测试增删改、调序、折叠保留子树、备注、软换行、损坏文件拒绝和未知字段/版本保护。

## Resolution

（待实现并验证后填写）
