# 拖拽对齐 XMind 26：实施计划 v1

> 结论先行：这不是"修几个 bug"，是把落点模型和预览机制换掉。
> 证据：在 XMind 26 上实测 7 次拖拽（截图 `tmp/*.png`），现行实现的方向正好相反。

## 1. XMind 实测模型（已验证）

| 操作 | 结果 |
| --- | --- |
| 拖到主题块**上半** | 插到该主题**前面**（同级） |
| 拖到主题块**下半** | 插到该主题**后面**（同级） |
| 拖到正中 | 算**前面**（平局向上） |
| 拖到主题块**右侧通道** | 成为它的**子级**（末尾） |
| 拖到**远处空白** | 生成**自由主题**（floating），脱离树 |
| 拖动过程 | 整张图**实时重排** + 落点蓝条；卡片跟手；源主题原地变淡 |
| Esc | 立即取消，布局还原 |
| Shift 多选 | 多个主题整组拖 |

核心一句话：**块上 = 同级重排，块右 = 变子级，远处 = 自由主题**。

## 2. 现行实现（差距清单）

| # | 现状 | 代码位置 | 目标 |
| --- | --- | --- | --- |
| 1 | 上半=前面、下半=**子级** | `newmind-view.ts:2242-2246`（注释还写着"与 XMind 一致"） | 下半=后面 |
| 2 | 右侧通道虽然存在，但被"下半=子级"抢走 | `newmind-view.ts:2195-2230` | 右通道=唯一子级入口 |
| 3 | 空白处**没有落点**（静默取消） | `dropHintAt` 返回 null | 空白=生成浮动主题 |
| 4 | 预览是装饰层（占位卡/引导线/虚框/呼吸框） | `render/scene.ts:566-717` | 真·实时重排：预览文档直接参与布局 |
| 5 | 候选变化就整图 `layoutChart` + `paintScene` | `newmind-view.ts:627-661` | 仅候选变化时重算，rAF 节流 |
| 6 | ghost 0.38 lerp 跟手发飘 | `newmind-view.ts:2290+` | 去 lerp 或 0.6，跟手 |
| 7 | 无 Esc 取消 | `onWindowKeydown` 只处理别的 Escape | 拖动中 Esc 取消 |
| 8 | 无边缘自动滚动 | — | 距边缘 40px 按帧滚动 |
| 9 | 多选拖只动一个（pointerdown 清空 selectedIds） | `newmind-view.ts:2069` | 多选整组拖 |
| 10 | 浮动主题不能拖回树、树不能拖成浮动 | `move-node` 只查树 | 双向移动 |
| 11 | 释放后 FLIP 飞向目标中心而不是槽位 | `animateMovedNodes` | 实时重排后基本不需要 FLIP |

## 3. 设计

### 3.1 落点解析（新纯函数模块）

`src/view/drop-target.ts`

```ts
export type DropTarget =
  | { kind: "sibling"; parentId: string; index: number; anchorId: string }
  | { kind: "child"; parentId: string; index: number }
  | { kind: "floating"; x: number; y: number };

export function resolveDropTarget(opts: {
  layout: ChartLayout;
  point: { x: number; y: number };
  structure: StructureMode;
  excludedIds: Set<string>;   // 被拖子树
  rootId: string;
}): DropTarget | null;
```

规则（自上而下，先命中先返回）：

1. **块命中**：`point` 在节点矩形内 → `sibling`，`index = 锚点索引`（上半）或 `锚点索引+1`（下半）；锚点是根 → 退化为 `child`，`index = 0`（上半）或 `children.length`（下半）。
2. **通道命中**：沿结构方向延伸的走廊（logic-right/mindmap 用右侧、logic-left 用左侧、org-down 用下方），命中多个时取**离指针最近的块**（子级通道天然赢过父级）。
   - 右侧走廊：`x ∈ [node.right - 12, 最右子级.right + 8]`，`y ∈ [块顶 - 40, 块底 + 40]`，无子级时右界 = `node.right + 120`
3. **空白**：都没命中 → `floating`，坐标用世界坐标 `point`。
4. 全程 `excludedIds` 过滤（不能拖进自己的子孙）。

### 3.2 预览（真·实时重排）

`src/view/drag-preview.ts`

```ts
export function buildDragPreview(
  document: NewMindDocument,
  ids: string[],
  target: DropTarget,
): NewMindDocument;
```

- 深拷贝 → 从树/浮动里摘出 `ids`（组拖时保留相对顺序）→ 按 target 插入树，或写入 `sheet.floating` 并附带 `position`。
- 视图新增 `private previewDocument`，`render()` 取 `this.previewDocument ?? store.getState().document`。
- 候选键 = `kind + nodeId + index`，键不变不重绘；指针移动只更新 ghost 的 CSS transform。
- 场景层：删掉"占位卡 + 引导线 + 虚线源框 + 呼吸父框"，改为**一条 2px 蓝色插入条**（sibling）或目标块右侧短竖线（child）。
- ghost 卡片保留：跟手、`opacity: .9`、阴影，尺寸按当前 scale。
- 释放：把 preview 丢弃，执行真实命令；FLIP 动画保留作兜底（一般位移为 0）。

### 3.3 命令层

- `move-node` 扩展：
  - `{ id, parentId, index }`：树 → 树（现状）
  - `{ id, floating: { x, y } }`：树/浮动 → 浮动（摘出、写 `position`）
  - `{ id, parentId, index }` 且源是浮动：浮动 → 树（删 `position`）
- 新增 `findAnyLocation(document, id)`：同时查树和 `sheet.floating`。
- 组拖：新增 `move-nodes { ids, target }`，store 内按顺序插入，索引自动修正（现有 `chart-store.ts:446-460` 的同父位移逻辑复用）。
- 校验：树内节点删除 `position`；浮动根必须有 `position`（`document.ts:799-804` 已强制）。

### 3.4 手势

| 手势 | 行为 |
| --- | --- |
| 4px 阈值 | 保留 |
| Esc | 拖动中取消：`dragState=null`、`previewDocument=null`、移除 ghost、`render()` |
| 边缘自动滚动 | 指针距画布边缘 <40px，按距离线性滚动（最多 24px/帧） |
| 多选组拖 | pointerdown 时选中数 >1 且点中其一 → 整组；组内只取最上层节点 |
| 拖到窗口外释放 | 用最后一次有效候选；无候选 = 回弹 |
| 根主题 | 不可拖动（现行为：拖根=平移画布，保留） |

### 3.5 浮动主题

- 树节点拖到空白：摘出成浮动，`position = pointAt(指针)`。
- 浮动主题拖到块上/通道：插回树。
- 浮动主题拖到空白：更新 `position`（`move-node` 的 floating 分支）。
- 浮动主题的树内子节点随父一起走（子树整体移动）。

## 4. 文件清单

| 文件 | 改动 |
| --- | --- |
| `src/view/drop-target.ts` | 新增：落点解析 |
| `src/view/drag-preview.ts` | 新增：预览文档构建 |
| `src/view/newmind-view.ts` | 拖拽状态、预览、Esc、组拖、自动滚动、浮动互转（约 300 行） |
| `src/model/chart-store.ts` | `move-node` 扩展 + `move-nodes` + `findAnyLocation` |
| `src/render/scene.ts` | 删除占位卡/引导线/源虚框，改插入条 |
| `styles.css` | ghost 跟手、插入条、拖动中主题样式 |
| `tests/drop-target.test.ts` | 新增：落点全分支 |
| `tests/drag-preview.test.ts` | 新增：预览文档结构 |
| `tests/view-integration.test.ts` | 重写 `dropHintAt` 旧断言（382-419） |

## 5. 验收

1. 单测：块上半/下半/正中、右通道（有子/无子）、空白→浮动、排除子孙、组拖顺序、浮动→树、树→浮动。
2. 集成：预览文档 → 布局 → 落点槽位与最终提交一致。
3. 截图对照：与 XMind 实测截图（`tmp/*.png`）逐张对照插入位置。
4. 用户手动拖一轮。

## 6. 分期

- **P1**：落点解析 + 预览 + 命令层 + Esc + 浮动互转（单节点）
- **P2**：多选组拖 + 边缘自动滚动 + 视觉打磨（插入条、ghost、无效目标）
- **P3**：测试补齐 + 截图对照 + `docs/acceptance-v2.md` 增补

## 7. 风险

- 每帧 `layoutChart` + `paintScene` 在 300+ 节点图上可能掉帧：先测；必要时按节点数降级为"只重排受影响子树"。
- 预览文档与真实命令的插入索引必须同一套逻辑，否则松手会跳一下（用同一个 `resolveDropTarget` → `buildDragPreview` → 命令三层共用）。
- 浮动主题在 `logic-left`/`mindmap` 下有镜像特判（`layout-chart.ts:432-438`），拖拽坐标要用世界坐标，别用屏幕坐标。
- 现有 180 个测试里与拖拽相关的断言要跟着改，不能只加不删。

## 8. 实现状态（2026-12-03）

- P1、P2 已落地：`src/layout/drop-target.ts`、`src/model/drag-preview.ts`、`chart-store` 的 `move-nodes` / `move-nodes-to-floating`、scene 插入条与父主题描边、view 的实时预览 / Esc 取消 / 组拖 / 边缘自动滚动。
- 视觉与 XMind 对齐后删掉了原来那套装饰层：不再画虚线占位框、实心蓝框和「+」，也不再给源主题套蓝色虚框，只保留"源主题淡化 + 插入条（或父主题描边）"。
- 测试：`tests/drop-target.test.ts`、`tests/drag-preview.test.ts`、`tests/chart-store.test.ts`（组拖、浮动）、`tests/view-integration.test.ts`（端到端拖拽、Esc、组拖）共 200 个用例通过。
- 截图：`npm run preview:drag` 用真实 layout/render 代码渲染四种落点，产出 `docs/drag-preview-*.png`；XMind 实测参考图已入库到 `docs/xmind-ref/`（槽位幽灵、胶囊条、悬停加号）。
- 待办：用户在 Obsidian 里亲手拖一轮确认手感（尤其是 jsdom 覆盖不到的自动滚动与 pointermove 频率）。

## 9. 视觉对齐 XMind 27.1（2026-12-04）

> 历史记录：本节是当时的中间实现，已被实测推翻；当前规格以 [drag-spec.md](./drag-spec.md) 为准（原位淡影 + 半透明跟手卡 + 同级/子级蓝色胶囊与连线，没有整槽框）。

真机截帧（XMind 27.1.5089，100% 缩放）量到的规格，替换掉此前"按静态截图猜"的版本：

| 元素 | XMind 实测 | 本轮实现 |
| --- | --- | --- |
| 强调色 | `#2EBDFF` | `DROP_BLUE`（scene.ts） |
| 被拖主题 | 待在目标槽位里，约 60% 不透明度，文字变灰 | 预览文档把节点放进槽位，box 0.6 / 文字 0.8 |
| 槽位描边 | 2px 青色圆角，外扩约 3px | `${id}:drop-slot` 描边，rx 19 |
| 同级插入 | 106×25 胶囊条，全圆角 | `drop-bar` 胶囊，rx 12.5 |
| 子级落点 | 父主题整圈描边 + 槽位胶囊 | `${parentId}:drop-parent` + 胶囊 |
| 悬停加号 | 24px 圆，右=加子级、下=加同级 | `plusBadge` + `data-plus-id` 点击处理 |
| 跟手卡片 | 没有 | 删除 DOM 幽灵卡与落位飞行动画 |

相关文件：`src/render/scene.ts`（DROP_BLUE、drop-slot、capsule、plusBadge）、`src/render/svg-painter.ts`（胶囊/槽位/加号的 class 与 data 属性）、`src/view/newmind-view.ts`（加号点击、去掉 showDragGhost/settleDragGhost）、`styles.css`（`.newmind-drop-pill` / `.newmind-drop-slot` / `.newmind-plus-hit`）、`tools/drag-preview/fixture.ts`（预览改用 `buildDragPreview`，新增 hover 模式）。

验证：tsc 干净、200 tests 通过、`main.js` 178.0kb；`npm run preview:drag` 重新产出五张截图（含 `drag-preview-hover.png`）。

仍未做：拖动过程中布局补间（目前落点变化是瞬时重排，XMind 有位移过渡）。
