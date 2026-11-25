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
- 2026-11-25 21:52 修正：新增节点原来用空字符串文本，`Esc` 或点到别处会留下看不见的空框。先试了「退出编辑时删除空节点」，但那样 `Tab` 连按两下会把嵌套变成同级。最终按 XMind 的做法改成占位文字：新建一级主题文本为「分支主题」、更深层为「子主题」，进入编辑时全选（直接打字即可覆盖），`Esc` 保留占位文字；`set-text` 收到空白文本直接视为未修改，因此不会出现空框。
- 2026-11-25 21:55 补充：`insert-parent` 命令此前只存在于 store、没有任何入口。现绑定为 `⌘Enter`（XMind 官方快捷键表没有记录，README 标注为自定义），选中节点被包进新的「分支主题」，新父节点直接进入全选编辑。
- 2026-11-25 22:10 真机反馈修正：用户验收时 `⌘Enter`、`⌘/` 无效，`⇧⌘N` 与 Obsidian 全局快捷键冲突。根因是画布键盘监听注册在 `window` 的冒泡阶段，Obsidian 的全局快捷键处理先跑并 `preventDefault`/`stopPropagation`，我们的处理器要么收不到，要么被 `event.defaultPrevented` 守卫劝退。修法：(1) `registerDomEvent(window, "keydown", …, { capture: true })`，捕获阶段先拿到事件；(2) 去掉 `defaultPrevented` 早退，改为自己 `stopPropagation` 阻断下游；(3) 顺手修 `⇧⌘/`——美式键盘上报 `key === "?"`，原判定只认 `"/"`，导致「全部折叠」永远进不去（现按 `key === "/" || key === "?" || code === "Slash"` 判定）。另外把 `runCommand`/`openNote` 提为 public 并新增三条无默认按键的命令（编辑备注、折叠展开、插入父主题），给不想抢 Obsidian 快捷键的用户留命令面板入口。新增 4 项「Obsidian 在 document 冒泡阶段吞掉 Cmd 组合键」的回归测试。
- 2026-11-25 22:30 真机诊断定案（上一轮的判断有误，以现场日志为准）：临时加了 `src/debug-log.ts`（写入 `<vault>/.obsidian/plugins/newmind/debug.log`），用户按步骤重载并复现后，日志给出两条根因：
  1. **快捷键「无效」其实是作用在了看不见的旧视图上。** 日志显示 `key Enter mod=true defaultPrevented=true`、`key / code=Slash mod=true` 等事件确实到达我们的捕获监听（说明捕获阶段修法是对的），但同时段 `file-open` 的目标文件根本没切到图视图（见下条），用户看到的是 Markdown 源码，而 `getActiveViewOfType(NewMindView)` 仍会返回「最近活跃的同类视图」，于是折叠/插入父主题都执行在了后台那张画布上。修法：`isActiveView()` 改为先比 `app.workspace.activeLeaf === this.leaf`，不一致时只认 `this.containerEl.contains(document.activeElement)`；命令的可用性判断也从 `getActiveViewOfType` 改为新增的 `activeChartView()`（只看 `activeLeaf.view instanceof NewMindView`）。
  2. **二次打开不渲染是 `file-open` 与叶子创建的竞态。** 日志里 `file-open: …/未命名逻辑图 5.md markdownLeaves=[…] leafFound=false` 且没有 `switched`：目标 Markdown 叶子在事件到达时还没创建，`findMarkdownLeaf` 返回 null 直接 return。修法：新增 `waitForMarkdownLeaf(filePath)`（8 次 × 60ms 轮询），`handleFileOpen` 在确认标记后等叶子出现再切视图；`findMarkdownLeaf` 先看 `activeLeaf` 是否就是目标 Markdown。
  3. `⇧⌘N` 确认无法在 DOM 里抢：日志同一时刻出现 `file-open: 未命名 3.md`，说明 Obsidian 的「新建笔记」在更早的捕获阶段已执行完。修法：删掉 `⇧⌘N` 的 DOM 分支，改为命令「NewMind: 编辑选中主题的备注」自带 `hotkeys: [{ modifiers: ["Mod", "Shift"], key: "N" }]`，冲突交给 **设置 → 快捷键** 由用户仲裁。
  新增回归测试 3 项：`file-open` 时叶子延迟创建仍切视图、备注命令带默认热键、切到别的标签页后快捷键不再作用在隐藏画布上（共 74 项全绿）。`src/debug-log.ts` 是临时的，v1 收尾前连同所有调用点一起删掉。
