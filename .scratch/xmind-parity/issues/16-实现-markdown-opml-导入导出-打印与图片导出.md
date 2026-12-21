<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:task -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-I13 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.018Z -->
<!-- DSH-BLOCKED-BY: 04 -->
# 16: 实现 Markdown/OPML 导入导出、打印与图片导出

Type: task

Blocked by: 04
Status: resolved
## Question

## 交付

- Markdown 大纲 ↔ 逻辑图互转（标题 / 列表层级）。
- OPML 导入导出。
- 打印 / PDF；PNG / SVG 导出（整图 / 选中分支）。
- 复制为图片 / Markdown。

## 验收

中文与软换行不丢；导出尺寸可配置；`npm test` / `npm run build`。

## Answer

完成大纲与图片导出：新增 `src/model/outline-formats.ts`（Markdown 缩进列表与 OPML 的导入导出，OPML 保留备注/链接，非法行给 warning）、`src/render/svg-export.ts`（按画布 bounds 生成独立 SVG，PNG 走 canvas 2x 渲染）；视图新增 `exportMarkdownFile/exportOpmlFile/exportSvgFile/exportPngFile/printChart/importOutlineFile`，文件写到当前笔记旁 `.outline.md`/`.opml`/`.svg`/`.png`，导入新建笔记；main 注册 7 条命令。`tests/outline-formats.test.ts` 4 项、`tests/svg-export.test.ts` 1 项通过，全量 177 项、build 160.1kb、smoke 32 条命令。

## 进度

- 进度：100%（2026-12-01T15:12:15+08:00）：Markdown/OPML 双向转换、SVG/PNG 导出、打印与 7 条命令完成
