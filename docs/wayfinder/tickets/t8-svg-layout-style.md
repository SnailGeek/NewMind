# T8 · SVG 向右布局与经典深色绘制

- 状态：closed
- 认领：lead
- 类型：wayfinder:task（HITL，需要视觉验收）
- 阻塞：T6

## Task

实现文字测量、动态节点尺寸、递归向右布局、折叠隐藏、SVG 节点/文字/分支色连接线和备注角标。视觉以 `docs/style-reference.png` 和 T2 实测常量为唯一基准；示例图应复现中心、四分支、四子主题的几何与颜色。第 5+ 色和折叠控件在 T4 未决时只能使用明确标注的临时回退，不伪称官方样式。

## Resolution

已实现 `src/layout/layout-chart.ts`（注入式文字测量、动态尺寸、递归向右布局、父节点按可见子块整体居中、折叠隐藏并重排、四色循环）与 `src/render/scene.ts` + `src/render/svg-painter.ts`（纯数据 scene 与无 Obsidian 依赖的 SVG 绘制）。常量取自 T2 实测：字号 56/36/28、最小尺寸 340×138 / 250×90 / 156×64、圆角 16、线宽 4、水平间距 200/52、同级间距 70/24、画布 `#0D0D0D`。用 `docs/examples/classic-dark.newmind.md` 渲染出的几何与参考图一致（root x=0 y=216 340×138，分支 x=540 y=0/160/320/480，子主题 x=842 居中对齐）。`docs/preview/preview.png` 与 `docs/style-reference.png` 并排比对通过：结构、四色、白底中心、深色子主题、圆角、线宽、间距一致；未做像素级 diff，第 5+ 分支仍为四色循环。
