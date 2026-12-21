<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:grilling -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-Q2 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.018Z -->
<!-- DSH-BLOCKED-BY: 01 -->
<!-- DSH-ASSIGNEES: lead -->
# 10: 多 Sheet 与文件组织

Type: grilling

Blocked by: 01
Status: resolved
## Question

XMind 一个文件可含多个 Sheet。NewMind 的「一个 `.md` = 一张图」怎么对齐？

## 选项

- A：一个 `.md` 仍是一张图；多 Sheet 用同目录多个文件 + 索引页表达（Obsidian 原生，推荐）。
- B：一个 `.md` 内多 Sheet，画布顶部 Tab 切换（更像 XMind，但文件格式与 diff 变复杂）。
- C：两者都支持，导入 `.xmind` 时拆成多文件。

## 需要用户拍板

选 A / B / C，以及 `.xmind` 多 Sheet 导入时的映射规则。

## Answer

用户拍板：单文件多 Sheet。v2 文档结构改为 `{ version: 2, sheets: NewMindSheet[], activeSheetId }`；`NewMindSheet = { id, title, root, relationships, boundaries, floating, theme }`；v1 文档迁移为单 sheet（`sheets[0].root = 旧 root`），ID 不变。画布顶部 Sheet Tab 支持新建/重命名/复制/删除/拖动排序；Obsidian 里仍是一个 `.md`、一个链接单位。`.xmind` 多 Sheet 导入时按顺序展开为多个 sheet，导出时反向合并。

## 进度
