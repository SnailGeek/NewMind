<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:research -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-R2 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.017Z -->
<!-- DSH-ASSIGNEES: lead -->
# 03: .xmind 格式与 XMind 26 快捷键

Type: research

Status: resolved
## Question

`.xmind` 文件的 zip / JSON 结构是什么？XMind 26 的 macOS 与 Windows 快捷键总表是什么？两者决定 P2 导入导出与 P0 交互对齐的可行性。

## 验收

- 记录 content.json / metadata.json / manifest.json / resources 的关键字段与嵌套（sheets、rootTopic、children.attached、markers、labels、notes、relationships、boundaries、summaries、callouts、style、extensions）。
- 给出最小可打开文件的 JSON 骨架；说明图片 / 附件 / 音频 / 公式 / 样式的存放。
- 整理 macOS / Windows 两套快捷键，标注官方文档 / 安装包 / 未证实。
- 产出 `docs/research/xmind-26-file-format-and-shortcuts.md`。

## Answer

研究完成，产出 `docs/research/xmind-26-file-format-and-shortcuts.md`（677 行）。关键结论：`.xmind` 是 zip；`content.json` 根为 sheet 数组，topic 用 `children.{attached,detached,summary,callout}`，资源统一 `xap:resources|attachments/<hash>.<ext>`；26 版写 `dataStructureVersion:"3"`、`layoutEngineVersion:"4"`；最小文件只需 content/metadata/manifest 三个 JSON 条目（已用 Python 生成校验，未在 GUI 双击验证）。快捷键以安装包注册表为准：官方转述的概要 `Shift+Cmd+]`、关系线 `Shift+Cmd+L`、全部折叠 `Shift+Cmd+/` 在 26.5.1107 上不成立。

## 进度
