# T3 · NewMind 文件格式草案

- 状态：closed
- 认领：lead
- 类型：wayfinder:prototype（HITL，产出草案给用户过目）
- 阻塞：无

## Question

设计「一张图 = 一个 `.md` 文件」的图数据格式：frontmatter 标记 + json 代码块。需要定：节点树结构（id / 文本 / children / 折叠态）、备注存储、未来富文本的预留位、格式版本字段、分支序号的表达（分支配色由序号推导，不存颜色本身）。产出：格式说明 + 一份示例文件，给用户过目后定稿。

## Resolution

用户在原型评审中选择「按草案定稿」。正式规则见 [NewMind 文件格式 v1](../../file-format-v1.md)，示例见 [classic-dark.newmind.md](../../examples/classic-dark.newmind.md)。

- 采用扁平 `version + root` 与稳定 Node ID；`children` 数组顺序同时决定显示和派生色。
- `note` 跟随节点；`collapsed` 只隐藏、不删除子树；坐标、颜色、选择、历史与视口均不持久化。
- 未来富文本走 `text + spans` 并升高版本，不引入 `content` 包装。
- 严格拒绝未知字段、重复/非法 ID 与不支持版本，禁止静默重编号或忽略后覆盖。
- 换行统一 LF；备注空白原文保留；序列化使用字段 allowlist。
- 用户确认插件拥有整个专用文件，额外 Markdown 内容不保证保留；写盘前仍须检查版本与外部修改。

原型与引导场景保留在一次性分支 `prototype/t3-file-format`（commit `d874cd2`），主分支不保留 HTML 原型。
