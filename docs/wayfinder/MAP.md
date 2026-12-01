# NewMind 探索地图

## Destination

一个可安装进 Obsidian 的 v1 插件「NewMind」：在专用文件中绘制/编辑**向右逻辑图**，视觉严格对齐 `docs/style-reference.png` 的 XMind 经典深色样式，快捷键对齐 XMind for Mac。本地图的终点是**插件本身做出来**——决策探明后，执行并入本地图（经 Q1 确认）。

## Notes

- 领域：Obsidian 插件（TypeScript + Obsidian API + SVG 渲染）
- 沟通语言：中文；术语以 `GLOSSARY.md` 为准（沿用 XMind 官方中文用词）
- 会话应加载的 skill：`research`（研究票）、`prototype`（原型票）、`codebase-design`（模块设计时）
- v1 范围基线（两轮 grilling 锁定，m00017–m00033）：
  - 结构：仅向右逻辑图
  - 编辑：选中、Tab 子节点、Enter 同级、Delete 删除、双击编辑文本、折叠/展开、撤销重做、方向键导航（单选）
  - 节点文本：纯文本 + 软换行（编辑时 Enter 确认 / Shift+Enter 换行）；**富文本明确不进 v1**（Q14）
  - 备注：纯文本备注 + 节点角标 + 点击弹出编辑器（Q15）
  - 存储：一张图 = 一个专用 `.md` 文件（frontmatter + json 代码块）；命令面板 / 右键菜单「新建逻辑图」
  - 视图：固定深色画布，不随 Obsidian 明暗主题；画布缩放 / 平移 / 适应画布
  - 样式：严格对齐 `docs/style-reference.png`
  - 平台：桌面端，macOS / Windows / Linux 三平台；快捷键层按平台取表（macOS `Cmd` 系，Windows / Linux `Ctrl` 系）
  - 拖拽换位 v1 不做
- 实现规格：`docs/v1-implementation-spec.md`；切片：T6 文档模型 → T7 文件视图 / T8 SVG 绘制 → T9 交互 → T10 整体验证与安装包

## Decisions so far

<!-- 每条一行：已关闭票的结论摘要 + 链接 -->

- [T1 · XMind macOS 默认快捷键清单](tickets/t1-xmind-macos-hotkeys.md)：官方快捷键已收齐（Tab / Return / Delete / ⌘Z / ⌘+/ 折叠 toggle / ⇧⌘N 备注 / ⌘R 回中心等）；方向键导航、适应画布、平移无官方记录，自行定义。详见 [研究文件](../research/xmind-macos-hotkeys.md)。
- [T2 · XMind 经典深色样式常量](tickets/t2-xmind-classic-dark-style.md)：基准图的画布、前四色、三级字号、几何间距和连接线已完成像素实测；实测值与推测值分记。第 5 个以后配色及折叠控件转入 T4 采集。详见 [研究文件](../research/xmind-classic-dark-style.md)。
- [T3 · NewMind 文件格式草案](tickets/t3-file-format-prototype.md)：用户确认 `version + root`、稳定 ID、顺序派生色、节点内备注与折叠态；严格校验防止静默数据丢失，未来富文本须升版本。详见 [文件格式 v1](../file-format-v1.md)。
- [T5 · Obsidian 自定义图视图与持久化 API](tickets/t5-obsidian-view-api.md)：采用 `TextFileView` + 标记检测 + `Vault.process` 冲突保护；不按扩展劫持普通 Markdown。详见 [研究文件](../research/obsidian-custom-view-api.md)。
- [T6 · 文档模型与文件格式实现](tickets/t6-document-model.md)：严格解析/序列化、树命令和撤销重做已完成；21 项纯模块测试及 TypeScript 检查通过。
- [T7 · Obsidian 插件骨架与文件视图](tickets/t7-obsidian-integration.md)：`TextFileView` + `Vault.process` 语义比较保存；只有带 `newmind: true` 标记的文件才自动切换视图，普通 Markdown 不被劫持；冲突判定用「最近一次读到的磁盘原文」逐字比较（语义比较会把本地编辑误判成外部修改、也会静默覆盖 JSON 块外追加的文字）；坏文件只读不写坏。普通 Markdown 内容不在插件控制范围，专用文件整体由插件重建。
- [T8 · SVG 向右布局与经典深色绘制](tickets/t8-svg-layout-style.md)：布局与绘制拆成纯布局 + 纯 scene + 无 Obsidian 依赖的 SVG painter；示例图几何与 `docs/style-reference.png` 对齐，视觉比对通过，并补了 1:1 像素比对（同文案样例下平均绝对差 3.49/255、差值 >30 占 2.77%、几何误差 ≤2px；第 5+ 分支为四色循环）。
- [T9 · 图编辑、备注与画布交互](tickets/t9-chart-interactions.md)：快捷键按 T1 的 v1 子集落地，画布快捷键统一 `preventDefault` + `stopPropagation` 且仅在活跃视图响应；`Backspace` 只删当前节点（子节点提升），`Delete` 删整棵子树。jsdom 里跑通了完整视图生命周期（渲染/编辑/保存/冲突/角标点击），并因此发现并修复了「保存必定被判定为冲突」的缺陷。
- [T11 · Windows / Linux 快捷键适配与验证](tickets/t11-windows-shortcuts.md)：快捷键收进 `src/view/keymap.ts` 一张平台化表，同时做匹配与显示（tooltip / aria-label 不再各写一份）；Windows 用 `Ctrl` 系并补 `Ctrl+Y` 重做、`F2` 备选备注、`Ctrl+Shift+=/-` 缩放等价键，Win 键组合不抢；新增 33 项平台相关测试（合计 110 项），README 与实现规格改为三平台键位表；Windows 真机逐条点按待用户自验。
- [T10 · 整体验证与安装包](tickets/t10-verification-release.md)：人工验收已通过（打开/二次打开自动进图视图、`⌘/` 折叠、`⌘Enter` 插入父主题、`⌥⌘N` 备注）。验收过程暴露并修掉三处真机缺陷：`file-open` 早于 Markdown 叶子创建导致的图视图不渲染、`getActiveViewOfType` 命中隐藏旧视图导致快捷键作用在看不见的画布上、`⇧⌘N` 被 Obsidian「新建笔记」抢先（备注改绑 `⌥⌘N`）。自动化验证扩到 77 项（含插件入口与 jsdom 视图生命周期），并据此修掉「保存必判冲突」「⌘0 语义错位」「file-open 并发重复切换」「普通笔记无谓全文读取」四个真实缺陷；像素比对与安装位置已记录，并已完成人工验收。

## Not yet specified

- 拖拽换位与自由排序
- 局部富文本四件套（加粗 / 斜体 / 文字颜色 / 高亮背景；Q14 结论）
- Windows 真机逐条验收（键位已实现并有自动化覆盖，见 T11）
- 多选与框选
- 明暗主题适配
- 任意笔记内嵌 `logicmind` 代码块视图
- 移动端
- 备注富文本化；字号 / 字体族 / 下划线 / 删除线

## Out of scope

- `.xmind` 文件互导（v2 另立工程）
- Markdown 大纲双向同步
- 多结构支持（树状图 / 鱼骨图 / 括号图等）
- 主题系统（v1 固定经典深色一套）
