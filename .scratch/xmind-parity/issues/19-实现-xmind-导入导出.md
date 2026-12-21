<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:task -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-I12 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.018Z -->
<!-- DSH-BLOCKED-BY: 03, 04, 10 -->
# 19: 实现 .xmind 导入导出

Type: task

Blocked by: 03, 04, 10
Status: resolved
## Question

## 交付

- 导入 `.xmind`：单 / 多 sheet、主题层级、备注、标记、标签、图片、关系线、边界、概要；未知特性降级并提示。
- 导出 `.xmind`：生成可被 XMind 26 打开的文件，含 content.json / metadata / manifest 与资源。
- 保真度报告：哪些字段往返、哪些丢失。

## 验收

用本机 XMind 26.5 实际打开导出文件；样例往返测试；`npm test` / `npm run build`。

## Answer

完成 .xmind 互导：`src/model/xmind.ts` 用 fflate 读写 zip，导入单/多 Sheet、层级、备注、标记、标签、图片、关系线、外框、概要，未知特性给 warning；导出 XMind 26 可打开的 content/metadata/manifest 与 xap:resources 图片。新增 `XMindFileModal`、视图工具栏导入/导出按钮、`import-xmind`/`export-xmind` 命令。`tests/xmind.test.ts` 5 项通过（zip 结构、主题字段往返、多 Sheet、资源映射、缺资源 warning），全量 172 项通过、build 152.8kb；导出样例经本机 XMind CLI `xmind validate` 为 0 errors/0 warnings，真实 XMind 文件可导入。

## 进度

- 进度：100%（2026-12-01T15:07:29+08:00）：导入导出、资源落盘、命令与测试完成，xmind CLI 校验通过
