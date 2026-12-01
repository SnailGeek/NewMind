# T11 · Windows / Linux 快捷键适配与验证

- 状态：closed（键位落地 + 自动化验收；Windows 真机逐条点按留给用户在真实库里自验，隔离实例的 CDP 方案失败：`--user-data-dir` 不影响 Obsidian 自己的 vault 注册表，重启后仍停在仓库选择页）
- 认领：lead
- 类型：wayfinder:task（HITL，需要 Windows 真机交互验收）
- 阻塞：T9、T10

## Task

v1 只做了 macOS 验收，快捷键层虽然按 `Cmd/Ctrl` 抽象，但 Windows 上存在三处实际缺口：工具栏 tooltip 与画布 `aria-label` 硬编码 `⌘` 符号；备注键 `⌥⌘N` 在 Windows 上等价为 `Ctrl+Alt+N`，但没有任何 Windows 专属备选键；没有 Windows 键位的测试证据。要求在 Windows 上把画布快捷键做成可发现、可验证的一等公民，同时不破坏 macOS 既有行为。

## Resolution

新增 `src/view/keymap.ts` 作为快捷键的唯一事实来源：一张 `Record<ShortcutId, Chord[]>` 表按 `PlatformId`（`mac` / `windows` / `linux`，Linux 复用 Windows）取键位，既做 `matchShortcut(event, platform)` 匹配，也生成 `shortcutLabel()` 文本给 tooltip 与 `aria-label`，避免「显示」和「真实绑定」再次漂移（旧代码「编辑备注」tooltip 写着 `⇧⌘N`，真实绑定却是 `⌥⌘N`）。

- 平台判定走 Obsidian 的 `Platform`（`isMacOS` / `isWin` / `isLinux`），构造 `NewMindView` 时可注入，测试里显式传 `"windows"`。
- 匹配要求修饰键精确相等：Windows / Linux 上按住 Win 键的组合一律不抢（留给系统）；macOS 上 `Ctrl` 继续作为 `Cmd` 的别名，不破坏旧习惯。
- Windows 键位：撤销 `Ctrl+Z`、重做 `Ctrl+Shift+Z` **与** `Ctrl+Y`（Windows 通行做法）、折叠 `Ctrl+/`、全部折叠 `Ctrl+Shift+/`、备注 `Ctrl+Alt+N` 与 `F2`（备选，避开与其它插件冲突）、插入父主题 `Ctrl+Enter`、回中心 `Ctrl+R`、实际大小 `Ctrl+0`、适应画布 `Ctrl+Shift+0`、缩放 `Ctrl+=` / `Ctrl+-`（`Ctrl+Shift+=`、`Ctrl+Shift+-` 等价）、调序 `Alt+↑↓`。
- 验收中发现并修掉的两个既有缺陷：`⇧⌘/` 在部分键盘/自动化里只上报 `key === "/"` 导致「全部折叠」进不去（现同时接受 `?` 与 `/`）；`zoom-out` 在 Windows 上按 `Ctrl+Shift+-` 才是 `-`（美式键盘上报 `_`），两套都接受。
- 验证：`tests/keymap.test.ts` 23 项（含「每个 tooltip 写法都能匹配回同一个动作」的不变量）、`tests/view-integration.test.ts` 新增 Windows 组 10 项（tooltip/aria、各组合键的实际效果、Win 键不抢）；全套 110 项通过（原 77 项）。README 快捷键表改为三列、`docs/v1-implementation-spec.md` §5 交互矩阵同步为 macOS / Windows·Linux 两列。
- 未做：Windows 真机 Obsidian 上的逐条点按。试过「独立 profile + CDP 驱动」的自动化验收：`Obsidian.exe --remote-debugging-port` 能连上，但 `--user-data-dir` 只改变 Electron 的缓存根，Obsidian 自己的 vault 注册表仍读默认位置，实例停在仓库选择页拿不到 `app`，故放弃；真机验收请按 README「安装」把产物装进真实库后自验。
- Windows 上的构建副产品：esbuild 覆盖写已存在的 `main.js` 被本机安全软件拦截（`Failed to write to output file: … Access is denied`），`esbuild.config.mjs` 改为 `write: false` + 自定义插件先写 `*.tmp` 再 `renameSync` 原子替换。
