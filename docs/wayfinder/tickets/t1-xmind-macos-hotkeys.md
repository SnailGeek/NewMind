# T1 · XMind macOS 默认快捷键清单

- 状态：closed（2026-11-24 解决）
- 类型：wayfinder:research（AFK）
- 阻塞：无

## Question

XMind for Mac（XMind 2020/Zen 及之后版本）的默认键盘快捷键完整清单是什么？重点覆盖：节点编辑（新建子节点/同级、删除、进入文本编辑、文本内换行）、节点导航、折叠/展开、撤销/重做、画布缩放与平移、备注、文件操作。并标注：v1 范围（结构编辑 + 折叠 + 撤销重做 + 缩放平移 + 备注 + 方向键导航）必须对齐哪个子集。

## Resolution

✅ 已解决。完整清单与 v1 对齐子集见 [`docs/research/xmind-macos-hotkeys.md`](../../research/xmind-macos-hotkeys.md)（全部条目来自 XMind 官方一手资料，含来源 URL）。

关键结论：
- v1 必须对齐：Tab 子节点、Return 同级（⇧+Return 在前）、Delete 删除、双击/空格进编辑、⇧+Return 换行、⌘+/ 折叠展开（按 toggle 实现）、⌘Z / ⇧⌘Z、⌘+ / ⌘- / ⌘0 缩放、⌘+滚轮缩放、⇧⌘N 备注、⌘R 回中心主题。
- 无官方记录、需自行定义：方向键导航、适应画布快捷键、平移快捷键（不可声称对齐 XMind）。
- 意外收获：⌘+⌫ 删除单节点保留子节点（v1 可选）；⌥+↑↓ 调同级顺序；全部折叠/展开共用 ⇧⌘+/（toggle 语义）。
