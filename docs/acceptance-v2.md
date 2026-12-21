# NewMind 2.0 验收记录

日期：2026-12-01。插件版本 2.0.0，最低 Obsidian 1.5.0，桌面端。

## 自动化回归

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 单元与集成测试 | `npm test` | 180 项通过 |
| 类型检查 + 生产构建 | `npm run build` | 通过，`main.js` 170.0kb |
| 构建产物冒烟 | `npm run smoke` | 1 个视图、32 条命令、1 个 ribbon、4 个事件 |
| `.xmind` 外部校验 | `xmind validate tmp/newmind-sample.xmind` | 0 errors / 0 warnings |
| `.xmind` 多 Sheet 校验 | `xmind validate tmp/newmind-multi.xmind` + `xmind sheets` | 0 errors / 0 warnings，正确列出两表 |
| 真实 XMind 文件导入 | `xmind create` 生成后 `importXMind` | 完整树，warnings 为空 |

## 手工验收清单（Windows Obsidian 1.15.1，1920×1032）

- [x] 安装：`.obsidian/plugins/newmind/` 放入 `main.js`、`manifest.json`、`styles.css`，启用后 ribbon 出现。
- [x] 打开：打开 `验收样例.md` 自动进入图视图，7 个主题、优先级标记、待办 ✓、标签 `#P0`、概要「第一阶段」全部渲染。
- [x] 文件切换：从文件列表连续点击多个图表文件，每次直接进入图视图；重复打开同一文件不会额外复制标签页。
- [x] 编辑：`Tab` 从 1 个子主题增到 2 个，新主题「分支主题」进入编辑态。
- [x] 富文本：`applyRichMark({bold:true})` 后节点 `spans: [{text:"分支主题",bold:true}]`；格式栏在选中主题上方显示。
- [x] 多 Sheet：`+` 后出现「Sheet 1」「Sheet 2」，文档 `sheets.length=2`，各表独立根。
- [x] 主题：切到 `classic-light` 后 SVG 背景 `fill="#FFFFFF"`；四结构下拉可写入活动 sheet。
- [x] `.xmind`：导出文件 `xmind validate` 0 errors/0 warnings；导入后生成新笔记并自动打开。
- [x] 导出：`.xmind`、`.png`（PNG 头 `89 50 4E 47`）、`.svg`、`.opml`、`.outline.md` 均生成成功。
- [x] 保存：多 Sheet 落盘 `version:2`、`sheets:2`、无顶层 `root`、`activeSheetId` 正确；v1 文件首次保存生成 `.bak` 并升级 v2。
- [x] 关系线：点击线选中变蓝、出现两个圆形控制点，拖动控制点改变曲线，`Delete` 删除；见 `relationship-editing.png`。
- [ ] 标记/媒体/关系线/外框/标注的右键交互未逐项点过（自动化测试覆盖）。
- [x] 拖拽落点对齐 XMind 26（本机实测核对）：主题块上半=插到该主题前、下半=插到该主题后（正压中线归前）；主题块右侧通道=成为该主题子级并追加到末尾；远处空白=松手变成浮动主题（有 `position`）；拖中心主题改为平移画布。
- [x] 拖拽预览是真·实时重排：每次落点变化都用"临时文档"跑一遍真实布局再重绘，目标位置出现 4px 蓝色插入条（子级目标是父主题描边 + 子级槽位插入条），被拖主题在原位淡化到 35%，松手后主题滑到新位置；不再有虚线占位框、实心蓝框和「+」。
- [x] 多选整组拖动：Shift 多选后按住其中一个拖动，整组按原顺序一起移动，只产生一步撤销；拖个空白处整组变成浮动主题。
- [x] 拖到画布边缘 48px 内自动平移视口（越靠边越快，每帧 18px），可以拖到屏幕外的节点；Esc 在拖拽中途取消并恢复原布局。
- [ ] 复制剪切粘贴未逐项点过（自动化测试覆盖）。
- [ ] 查找替换的界面按钮、仅显示匹配分支未逐项点过（自动化测试覆盖）。
- [ ] 大纲/演示/ZEN/打印未逐项点过（自动化测试或构建覆盖）。
- [ ] 本机 XMind 26.5 图形界面双击打开导出文件未执行；已用 `xmind validate` 与 `xmind sheets` 校验结构和表。

## 已知限制

- 仅四种结构（向右/向左逻辑图、思维导图、组织结构图），XMind 更细的结构族未做。
- 备注弹窗为纯文本；贴纸、音频转写、公式编辑预览、甘特图/AI/协作不在范围。
- 主题配色为五套内置骨架，不支持任意自定义主题导入；第 5 条以后分支按色板循环。
- 未做跟随 Obsidian 明暗主题自动切换。

## 本轮 GUI 验收截图

![NewMind 2.0 在 Windows Obsidian 中的多主题样例](acceptance-v2.png)

拖动分支主题时的视觉（由真实 `src/layout` + `src/render` 代码渲染，同一套代码路径，不是手工绘制的示意图）。这是按 XMind 27 实测规格重做的版本：被拖主题以 60% 不透明度直接待在目标槽位里、外圈 2px `#2EBDFF` 描边，落点用 106×25 的胶囊条标出，不再有跟手卡片。

插到「二」上方：被拖的「三」已经落到目标槽位里（半透明 + 青色描边），槽位上沿是胶囊形插入条：

![同级插入槽位与胶囊插入条](drag-preview-sibling.png)

成为「二」的子级：父主题整圈青色描边，「三」作为第一个子级出现在子级槽位：

![成为子级时的父主题描边与子级槽位](drag-preview-child.png)

拖到空白处：没有插入条，源主题保持淡出，松手后变成浮动主题（与 XMind 一致）：

![拖到空白处没有落点提示](drag-preview-floating.png)

多选整组拖动：组内主题一起淡出并保持组内顺序，只记一步撤销：

![多选整组拖动的落点提示](drag-preview-group.png)

悬停主题时，右侧出现「加子级」、下方出现「加同级」的青色加号：

![悬停主题时的加子级/加同级按钮](drag-preview-hover.png)

关系线选中后的蓝色高亮与两个贝塞尔控制点：

![关系线选中并调整形状](relationship-editing.png)

宽窗口下属性面板浮在右侧；窄容器（≤560px）下自动改为底部抽屉。验收中发现并修复：查找栏缺 `[hidden]` 规则导致常显；概要/标注未计入 `layout.bounds` 导致「适应画布」裁掉；适应画布未给右侧属性面板留出空间。
