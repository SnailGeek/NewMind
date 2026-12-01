# NewMind v1 实现规格

## 1. 完成定义

在桌面版 Obsidian（macOS / Windows / Linux）中，用户可以新建并重新打开专用 `.md` 逻辑图；添加、选择、编辑、删除、调序、折叠节点；编辑纯文本备注；撤销重做；缩放、平移、适应画布。默认示例在视觉上对齐 `docs/style-reference.png`，普通 Markdown 不受影响，异常文件不会被静默覆盖。

## 2. 已确认约束

- 仅向右逻辑图，固定深色画布，桌面端（macOS 已人工验收；Windows / Linux 键位按 `Ctrl` 系实现并有自动化覆盖）。
- 单选；节点与备注均为纯文本；Enter 确认、Shift+Enter 软换行。
- SVG 绘制；中文 IME composition 期间不处理提交键或画布快捷键。
- 文件格式严格遵循 `docs/file-format-v1.md`；一张图由一个专用 Markdown 文件承载。
- 不持久化颜色、坐标、选择、撤销栈或视口；分支配色由顶层顺序派生。
- v1 不做拖拽换位、多选、富文本、明暗主题、移动端、XMind 文件互导或 Markdown 大纲同步。

## 3. 模块与 seam

### `src/model/document.ts`

纯数据与严格校验。对外只暴露文档类型、解析/校验和 ID 生成；不知道 Obsidian、DOM 或 SVG。

### `src/model/file-format.ts`

`parseNewMindMarkdown(text): NewMindDocument` 与 `serializeNewMindMarkdown(document): string`。解析失败抛出带用户可读原因的格式错误；只有完整成功的文档才能进入编辑器。

### `src/model/chart-store.ts`

一个深模块，隐藏树查找、结构命令、选择、导航和撤销重做。视图通过状态订阅和命令执行使用它，不直接 splice 节点树。ID 生成器可注入，以便测试复制、撤销和选择稳定性。

### `src/layout/layout-chart.ts`

纯布局模块。注入文字测量函数，输出节点矩形、连接线路径与内容包围盒；布局不读写文件，也不知道 Obsidian。这样可用固定测量器测试参考图坐标。

### `src/render/svg-renderer.ts`

把布局和文档状态绘制成 SVG；颜色常量与几何常量集中管理。编辑覆盖层、备注弹窗和 Obsidian 事件不进入布局模块。

### `src/view/newmind-view.ts`

Obsidian adapter：文件生命周期、安全保存、DOM 事件、文本编辑覆盖层、视口、命令与渲染协调。普通 Markdown 的识别和视图切换遵循 T5 的公开 API 结论。

### `src/main.ts`

只负责插件注册、命令、ribbon 与文件菜单；不复制树操作或布局逻辑。

## 4. 布局规则

- root → 第一层分支水平净间距 `200`；其余父子净间距 `52`。
- 第一层级兄弟净间距 `70`；更深层级使用统一的紧凑间距（参考图没有同父多子主题样本，不能伪称已测）。
- 节点最小尺寸：中心 `340×138`、分支 `250×90`、子主题 `156×64`；圆角 `16`。
- 文字按实测字号/字重/行高测量，手动换行增加高度，长文本增加宽度；不引入 v1 未决定的自动排版系统。
- 有可见子节点时，父节点垂直居中于子树；折叠节点按自身高度参与布局，后代不显示但仍保留在文档中。
- 连接线宽 `4`，无箭头，继承顶层分支色。参考图的四条主曲线采用已记录的拟合思路；动态布局使用同一视觉规律的参数化贝塞尔，不声称是 XMind 官方算法。
- 前四色严格使用 T2 表；第五色以后临时循环已知四色，待 T4 样例后替换，不写文件。

## 5. 交互矩阵

| 操作 | macOS | Windows / Linux |
|---|---|---|
| 新建子节点并编辑 | Tab | Tab |
| 新建后/前同级节点 | Return / Shift+Return | 同左 |
| 插入父主题 | Cmd+Return | Ctrl+Return |
| 删除子树 | Delete | Delete |
| 删除单节点保留子节点 | Backspace | Backspace |
| 编辑 / 确认 / 换行 | 双击或 Space / Return / Shift+Return | 同左 |
| 撤销 / 重做 | Cmd+Z / Shift+Cmd+Z | Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y） |
| 折叠当前 / 全部切换 | Cmd+/ / Shift+Cmd+/ | Ctrl+/ / Ctrl+Shift+/ |
| 同级调序 | Option+↑↓ | Alt+↑↓ |
| 备注 | Option+Cmd+N | Ctrl+Alt+N（备选 F2） |
| 回中心 | Cmd+R | Ctrl+R |
| 缩放 / 实际大小 / 适应 | Cmd+= / Cmd+- / Cmd+0 / Shift+Cmd+0；Cmd+滚轮 | Ctrl 对应；Ctrl+滚轮 |
| 导航 | ↑↓ 同级，← 父，→ 首个可见子节点 | 同左 |
| 平移 / 适应 | 空白拖拽、普通滚轮；工具栏适应按钮 | 同左 |

键位表是唯一事实来源：`src/view/keymap.ts` 同时提供「匹配」和「显示」，工具栏 tooltip、画布 aria-label 与真实绑定不会再各写一份。macOS 上 Ctrl 可作为 Cmd 的别名；Windows / Linux 只认 Ctrl，Win 键组合不抢。

新节点创建后选中并进入文本编辑；删除后选中合理的相邻节点或父节点；撤销重做恢复文档与当时选择。root 不删除。

## 6. 数据安全

- 严格字段 allowlist、唯一 ID、类型和版本检查；解析失败进入错误视图，不提供保存。
- 写盘使用规范序列化结果；写盘前重新读取并检查版本与外部修改。
- 折叠绝不删子树；文字/备注中的换行、反斜杠、Unicode 原样按规范处理。
- 未实现富文本；未来带 `spans` 的高版本文件不得由 v1 写回。

## 7. 验证

- 纯模块测试：格式往返、每个异常规则、所有树命令、选择恢复、撤销重做、折叠和调序。
- 布局测试：示例的父右缘→子左缘间距、整组居中、颜色随顺序重算、折叠后坐标重排。
- 构建：`tsc --noEmit` 与生产 bundle 无错误。
- 视觉：默认示例截图对照参考图；长文本、软换行、空文本、多子节点、折叠和备注状态另留证据。
- 集成：新建→编辑→重开→撤销→外部修改冲突→普通 Markdown 打开。无法自动执行的部分必须列为手动验收。
