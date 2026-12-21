<!-- DSH-FORMAT: md-v1 -->
<!-- DSH-PARENT: 00 -->
<!-- DSH-LABELS: wayfinder:task -->
<!-- DSH-IDEMPOTENCY-KEY: deck-plan-newmind-xmind-parity-v2-child-I11 -->
<!-- DSH-CREATED: 2026-12-01T01:44:34.018Z -->
<!-- DSH-BLOCKED-BY: 04 -->
# 15: 实现 Outliner、ZEN 与 Pitch/演示

Type: task

Blocked by: 04
Status: resolved
## Question

## 交付

- Outliner：大纲视图与画布双向同步，支持 Tab / Shift+Tab 缩进。
- ZEN：隐藏工具栏与干扰元素的全屏专注模式。
- Pitch / 演示：按分支逐级展开的演示模式，方向键翻页，Esc 退出。

## 验收

演示不修改数据；大纲编辑与画布一致；`npm test` / `npm run build`。

## Answer

实现大纲、专注模式与演示：新增 outliner.ts（outlineRows/findLocation/indentTopic/outdentTopic/pitchFrames）与 OutlinerModal（缩进输入框、Tab/Shift+Tab 调整层级、改字即时同步 ChartStore）、PitchModal（深度优先逐条展示主题/备注/路径，方向键翻页，只读）、视图 toggleZen（隐藏工具栏/属性面板/Sheet 栏/状态栏，Esc 退出）；注册 open-outliner/start-pitch/toggle-zen 命令并补样式与测试。167 项测试通过，npm run build 通过（main.js 127.0kb）。

## 进度

- 进度：100%（2026-12-01T14:53:16+08:00）：大纲双向同步、ZEN 专注模式与只读演示模式完成，167 项测试与构建通过
