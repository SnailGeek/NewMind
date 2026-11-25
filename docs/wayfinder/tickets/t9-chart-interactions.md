# T9 · 图编辑、备注与画布交互

- 状态：closed
- 认领：lead
- 类型：wayfinder:task（HITL，需要 macOS 交互验收）
- 阻塞：T7、T8

## Task

接通单选、方向键、Tab/Return 增节点、Delete、双击/空格编辑、Enter 确认与 Shift+Enter 软换行、撤销重做、调序、折叠、备注弹窗、缩放/平移/适应画布/回中心。快捷键按 T1 的 v1 子集，Cmd/Ctrl 抽象；中文 IME composition 期间不得误提交或触发画布快捷键。

## Resolution

已接通 `NewMindView` 交互：单选与方向键导航、`Tab` 子节点、`Enter`/`Shift+Enter` 同级（后/前）、`Delete` 删子树、`Backspace` 只删当前节点并提升子节点、双击与 `Space` 编辑、编辑中 `Enter` 确认 / `Shift+Enter` 软换行 / `Esc` 放弃、`⌘Z`/`⇧⌘Z`、`⌘/` 折叠与 `⇧⌘/` 全部折叠、`⇧⌘N` 备注弹窗、`⌥↑↓` 调序、`⌘=`/`⌘-`/`⌘0` 与 `⌘`+滚轮缩放、`⌘R` 回中心、空白拖拽平移。所有画布快捷键在 `preventDefault` 后 `stopPropagation`，且仅在活跃视图、非编辑态、无 `modal-container` 时响应；IME composition 期间不提交。macOS 交互验收留待 T10。

- 2026-11-25 21:50 修正：`⌘0` 原实现成「适应画布」，但 XMind 的 `⌘0` 是「实际大小」(100%)，属对齐错误。现改为 `⌘0` = 实际大小并把选中主题居中，`⇧⌘0` = 适应画布（XMind 官方无此快捷键，标注为自定义）；同时处理 Shift+0 在美式键盘上报 `key === ")"` 的情况，改按 `code === "Digit0"` 兜底。
