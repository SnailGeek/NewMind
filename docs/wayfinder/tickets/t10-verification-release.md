# T10 · 整体验证与可安装包

- 状态：in progress
- 认领：lead
- 类型：wayfinder:task（HITL，需要最终验收）
- 阻塞：T7、T8、T9

## Task

运行类型检查、单元测试和生产构建；用示例与异常文件验证数据安全；制作可视回归证据；生成包含 `main.js`、`manifest.json`、`styles.css` 的可安装目录与安装说明。若本机存在 Obsidian 测试库则做实际加载验证，否则明确区分自动验证与用户手动验收，不声称未执行的测试已通过。

## Resolution

（待完整验证后填写）

## Progress

- 2026-11-25 21:2x：`npx tsc --noEmit` 通过；`npm test` 30 项通过；`npm run smoke` 通过（1 视图 / 3 命令 / 1 ribbon / 2 事件）；`npm run preview` 生成 `docs/preview/preview.png` 并与 `docs/style-reference.png` 人工比对一致。
- 安装包：仓库根目录的 `main.js`、`manifest.json`、`styles.css`（约 38KB 打包产物），安装脚本 `tools/install-plugin.mjs` 已就位。
- 已按用户批准安装到 `/Users/zero/Nutstore Files/知识库/.obsidian/plugins/newmind`。等待用户在 Obsidian 中重载并验收：新建/编辑/折叠/备注/撤销/重启恢复/源码视图/冲突提示。
- 尚缺：真实 Obsidian 内的交互与视觉确认；确认后补 Resolution 并关闭本票。
- 2026-11-25 21:35：补 jsdom 视图集成测试（`tests/view-integration.test.ts`，`tests/support/obsidian-stub.ts`），`npm test` 现 48 项通过。**测试抓到真实缺陷**：`save()` 原来拿磁盘文本与「待写 payload」比较来判断冲突，导致任何本地编辑都被误判为外部修改、永远存不下去；已改为逐字比较「最近一次读到的磁盘原文」与磁盘现状，并在冲突后提供显式覆盖/重新载入。顺带加了无 canvas 环境的文字测量回退，避免视图构造直接抛错。
