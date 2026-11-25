# T10 · 整体验证与可安装包

- 状态：in progress
- 认领：lead
- 类型：wayfinder:task（HITL，需要最终验收）
- 阻塞：T7、T8、T9

## Task

运行类型检查、单元测试和生产构建；用示例与异常文件验证数据安全；制作可视回归证据；生成包含 `main.js`、`manifest.json`、`styles.css` 的可安装目录与安装说明。若本机存在 Obsidian 测试库则做实际加载验证，否则明确区分自动验证与用户手动验收，不声称未执行的测试已通过。

## Resolution

（待完整验证后填写）

## Progress

- 2026-11-25 21:2x：`npx tsc --noEmit` 通过；`npm test` 30 项通过；`npm run smoke` 通过（1 视图 / 3 命令 / 1 ribbon / 2 事件）；`npm run preview` 生成 `docs/preview/preview.png` 并与 `docs/style-reference.png` 人工比对一致。
- 安装包：仓库根目录的 `main.js`、`manifest.json`、`styles.css`（约 38KB 打包产物），安装脚本 `tools/install-plugin.mjs` 已就位。
- 已按用户批准安装到 `/Users/zero/Nutstore Files/知识库/.obsidian/plugins/newmind`。等待用户在 Obsidian 中重载并验收：新建/编辑/折叠/备注/撤销/重启恢复/源码视图/冲突提示。
- 尚缺：真实 Obsidian 内的交互与视觉确认；确认后补 Resolution 并关闭本票。
- 2026-11-25 21:35：补 jsdom 视图集成测试（`tests/view-integration.test.ts`，`tests/support/obsidian-stub.ts`），`npm test` 现 48 项通过。**测试抓到真实缺陷**：`save()` 原来拿磁盘文本与「待写 payload」比较来判断冲突，导致任何本地编辑都被误判为外部修改、永远存不下去；已改为逐字比较「最近一次读到的磁盘原文」与磁盘现状，并在冲突后提供显式覆盖/重新载入。顺带加了无 canvas 环境的文字测量回退，避免视图构造直接抛错。
- 2026-11-25 21:40：补三条交互测试（双击进编辑、备注角标开弹窗、折叠角标折分支），`npm test` 51 项通过。新增 `docs/examples/style-parity.newmind.md`（与参考图同文案）与 `tools/preview.ts` 的 `?mode=pixel` 1:1 取景，产出 `docs/preview/preview-1x.png`、`docs/preview/diff.png`；与 `docs/style-reference.png` 的像素比对：平均绝对差 3.49/255、差值 >30 占 2.77%、内容框几何误差 ≤2px（全局最优平移 (-1,+1) 可把差值降到 2.71，说明只剩 1px 级取景偏差与文字抗锯齿差）。
- 2026-11-25 21:45：构建产物已重装到 `/Users/zero/Nutstore Files/知识库/.obsidian/plugins/newmind/`（main.js 39KB、manifest.json、styles.css，与仓库构建逐字节一致）。等待用户在 Obsidian 里重载插件后完成人工验收；自动验证到此为止。
- 2026-11-25 22:00：新增 `tests/plugin-main.test.ts`（14 项）覆盖插件入口：注册面、`file-open` 自动切换、普通笔记不被劫持、无同文件叶子时不切、切换进行中不重复切、新建逻辑图改名、两条命令的 `checkCallback`、`onunload` 收尾。由此又修掉两个真实问题：(1) `handleFileOpen` 在 `await` 之前没占位，两次快速 `file-open` 会同时通过守卫各切一次视图，现在先占位再 await；(2) 普通笔记每次打开都会 `cachedRead` 一次全文判定标记，现在 frontmatter 已索引时直接信任缓存。`npm test` 65 项通过。
- 2026-11-25 22:05：核对运行环境——Obsidian 1.12.7（≥ `minAppVersion` 1.5.0），`community-plugins.json` 已包含 `newmind`（用户已启用），库里暂时还没有带 `newmind: true` 的文件。插件文件在启用之后又被重装过（修复 ⌘0 语义与 file-open 并发），所以人工验收前需要在第三方插件里再点一次「重新加载」。

- 2026-11-25 22:40 人工验收完成。修掉两处真机缺陷后按步骤复验通过：(1) `file-open` 与 Markdown 叶子创建的竞态——新增 `waitForMarkdownLeaf`（8×60ms 轮询）+ `layout-change`/`active-leaf-change` 兜底切视图（幂等 `switchActiveLeafIfChart`，2 秒内不回切同一文件，避免多开标签页）；(2) 快捷键"无效"其实是作用在 `getActiveViewOfType` 命中的隐藏旧视图上——`isActiveView()` 改为认 `activeLeaf` 身份或容器内焦点，命令可用性也改走 `activeChartView()`。备注从 `⇧⌘N` 改绑 `⌥⌘N`（Obsidian「新建笔记」在更早的捕获阶段就执行完，抢不回来），并重做弹窗样式（跟随主题变量、满宽输入框、按钮右对齐）。临时诊断模块 `src/debug-log.ts` 已在验收后删除。`npm test` 77 项全绿。
