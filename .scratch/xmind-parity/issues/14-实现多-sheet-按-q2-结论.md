<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:task -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-I9 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.018Z -->
<!-- DSH-BLOCKED-BY: 10, 04 -->
# 14: 实现多 Sheet（按 Q2 结论）

Type: task

Blocked by: 10, 04
Status: resolved
## Question

## 交付

按 Q2 的决定实现多 Sheet 载体：
- 若是多文件：索引页 / 同目录导航 + 新建 / 重命名 / 删除 sheet。
- 若是单文件多 sheet：顶部 Tab、增删改、各自视口与结构。
- `.xmind` 多 Sheet 导入时的映射。

## 验收

切换不丢撤销栈 / 视口；文件格式往返；`npm test` / `npm run build`。

## Answer

单文件多 Sheet 已完成：ChartStore 新增 add-sheet/remove-sheet/rename-sheet/select-sheet，切换时同步 document.root 镜像；视图顶部 Tab 支持切换、双击重命名、右键删除，新建/删除命令已注册；单 Sheet 仍写 {version:2,root}，多 Sheet 写 {version:2,sheets,activeSheetId} 且不写顶层 root；v1 迁移为 sheet[0]。npm test 156 通过、npm run build 通过（116.8kb）。

## 进度

- 进度：100%（2026-12-01T14:40:10+08:00）：多 Sheet 模型命令、Tab UI、保存/迁移与测试全部完成
