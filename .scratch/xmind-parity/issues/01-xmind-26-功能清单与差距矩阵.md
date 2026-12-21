<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:research -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-R1 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.017Z -->
<!-- DSH-ASSIGNEES: lead -->
# 01: XMind 26 功能清单与差距矩阵

Type: research

Status: resolved
## Question

XMind 26.5（本机 26.5.1107）到底有哪些用户可见功能？每一项在桌面离线是否可用？对照 NewMind v1，缺哪些、按 P0/P1/P2/排除怎么分级？

## 验收

- 覆盖官方用户指南全部栏目，不遗漏 Sheet / Structure / Text / Branch / Relationship / Boundary / Summary / Callout / Label / Local Image / Floating Topic / Marker / Sticker / Note / Audio Note / Link / To-Do / Task / Numbering / Attachment / Equation / Floating Toolbar / Style / Skeleton / Color Theme / Global Font / Branch Line Width / Find & Replace / Topic Filtering / View All Notes / Topic Count / Import / Export / Print / Markdown to Mind Map / Outliner / ZEN / Pitch / Gantt / Zone 等。
- 每条给出：用户可见行为、桌面离线可用性、NewMind v1 有/部分/无、差距等级。
- 产出 `docs/research/xmind-26-feature-inventory.md`，来源可追溯。
- 明确标注事实 / 安装包字符串 / 推断。

## Answer

研究完成，产出 `docs/research/xmind-26-feature-inventory.md`（521 行）。结论：v1 已覆盖「树 + 折叠 + 缩放 + 四色 + 自有格式」最小闭环；差距分三层——表达力（富文本/备注富文本/标记/编号/图片）、结构力（多结构/多画布/浮动主题/联系线/外框/概要）、互通力（导入导出）。P0 五项：富文本主题、多结构、层级操作完备、富文本备注、浮动主题；P1 以联系线/外框/概要/标签/标记/图片/样式面板/折叠增强为主；P2 以 PNG/SVG/PDF/Markdown/OPML 导出与 `.xmind` 互导为主。P3/排除：甘特、Pitch、Zone、贴纸、密码、文件缓存、协作、AI。三处证据冲突（外框键、Mac 查找键、链接上限）已列为未证实。

## 进度
