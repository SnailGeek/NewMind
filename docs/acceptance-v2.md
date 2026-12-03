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
- [x] 多选拖拽：拖动分支主题时原位置显示蓝色虚线占位框，当前目标显示实心蓝框和「+」，松手后主题滑入新布局；拖中心主题改为平移画布，节点显示抓取光标。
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

拖动分支主题时的幽灵卡片、蓝色目标高亮与落点提示：

![拖动分支主题时的反馈](drag-xmind-style.png)

拖动中的新效果：原位置蓝色虚线占位框、当前目标实心蓝框与「+」：

![拖动占位框与落点蓝框](drag-placeholder.png)

靠近父主题右侧空白区也会进入子级判定，显示蓝色引导线、目标蓝框和插入位置的蓝色实心占位框：

![靠近父主题时的蓝色引导线与实心占位框](drop-proximity.png)

拖中心主题改为平移画布；普通主题拖动时显示抓取光标、带阴影幽灵卡片，释放到目标上/下半区改同级顺序，拖到主题中间改父子。

关系线选中后的蓝色高亮与两个贝塞尔控制点：

![关系线选中并调整形状](relationship-editing.png)

宽窗口下属性面板浮在右侧；窄容器（≤560px）下自动改为底部抽屉。验收中发现并修复：查找栏缺 `[hidden]` 规则导致常显；概要/标注未计入 `layout.bounds` 导致「适应画布」裁掉；适应画布未给右侧属性面板留出空间。
