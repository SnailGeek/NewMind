# XMind 26 桌面版功能盘点与 NewMind v1 差距矩阵

> 研究目的：为 NewMind（Obsidian 插件）后续版本规划提供「XMind 26 用户可见功能全集」的对照基线。
> 事实来源：本机 XMind 安装包（一手）+ XMind 官方用户指南（一手）。推断与未证实项在正文与第 5 节显式标注。

---

## 1. 版本与来源

### 1.1 版本事实

| 项 | 值 | 证据 |
| --- | --- | --- |
| 产品名 / 显示版本 | `Xmind 26.5.1107` | 注册表 `HKCU\...\Uninstall` 项 `DisplayName`、`DisplayVersion` |
| 可执行文件版本 | `26.5.1107.202609082009` | `G:\program\Xmind\Xmind.exe` 的 VersionInfo（FileVersion / ProductVersion，FileDescription = `Xmind`） |
| 包内版本 | `26.05.01107` | `app.asar` 内 `/package.json` 的 `version` |
| 包内 buildNumber | `202609082009`（即 2026-09-08 20:09） | 同上 `buildNumber` |
| commitHash | `36815afbc11fb7f79bedf39059bdcd6a4b035077` | 同上 |
| releaseType | `vana_win32` | 同上 |
| 安装包体积 / 条目数 | 216,973,243 字节 / 6931 个条目 | `G:\program\Xmind\resources\app.asar` 头部解析 |

**关于「构建日期 2026-10-27」**：用户口述的构建日期与包内 `buildNumber`（2026-09-08 20:09）不一致，安装目录文件时间戳亦受安装/更新行为影响。**未证实**哪个是真实构建日；本文只使用可复现的 `buildNumber` 与 exe 版本号，不采用口述日期。

### 1.2 来源清单（抓取日期 2026-12-01）

一手（安装包）：

- `G:\program\Xmind\resources\app.asar`（解包读取 `/package.json`、`/static/locales/zh-CN/translation.json`、`/static/locales/en-US/translation.json`、`/static/assets/images/structures/**`、`/static/images/tool-bar-menu/**`、`/renderer/*.js` 中的命令注册表）
- `G:\program\Xmind\Xmind.exe`（VersionInfo）、注册表 Uninstall 项

一手（官方用户指南，全部 60 篇 + 索引页，均以 node 直连抓取正文）：

- 索引：`https://xmind.com/user-guide`
- Getting Started：`/intro-new`、`/xmind-glossary-new`、`/preferences-new`、`/preferences-shortcuts-new`、`/account-new`
- Xmind Basics：`/create-new`、`/file-location`、`/sheet-new`、`/structure-new`、`/topic-editing-new`、`/text-new`、`/branch-new`、`/relationship-new`、`/boundary-new`、`/summary-new`、`/callout-new`、`/label-new`、`/pic-new`、`/smart-guideline`、`/floating-topic`
- Enriching a Topic：`/marker-new`、`/sticker-illustration-new`、`/note-new`、`/audio-note-new`、`/link-new`、`/to-do`、`/task`、`/to-do-vs-task`、`/export-task`、`/numbering-new`、`/attachment-new`、`/equation-new`、`/floating-toolbar`、`/add-topic-button`
- Styling：`/style-new`、`/quick-style-new`、`/copy-paste-style-new`、`/update-style-new`
- Global Format：`/skeleton-new`、`/color-theme-new`、`/background-color-new`、`/global-font-new`、`/branch-line-width-new`、`/map-style-new`、`/advanced-layout-new`、`/custom-themes-new`
- Browsing：`/fold-unfold-subtopic-new`、`/find-and-replace-new`、`/topic-filtering-new`、`/view-note-new`、`/zoom-in-out-new`、`/topic-count-new`
- Files：`/import-new`、`/export-new`、`/save-file-new`、`/merge-xmind-files-new`、`/set-password-new`、`/file-cache-new`、`/print-new`、`/sharing-to-xmind-gallery-new`、`/markdown-to-mind-map`
- Sharing / Team：`/sharing-and-collaborating`、`/comment`、`/team-management`、`/team`、`/space`、`/sso`
- AI：`/xmind-ai`、`/xmind-ai-chatbot/web`、`/create-with-ai/web`、`/grow-ideas`、`/ai-work-breakdown`、`/ai-generated-to-dos`、`/pitch-video`、`/image-to-mind-map`、`/chatgpt-apps`、`/xmind-mcp`、`/xmind-cli`、`/remove-image-background`、`/map-refine`、`/mask-data`、`/make-image`、`/thinking`、`/brainstorming`、`/integration`、`/reorganize`、`/ai-explain`、`/draw-to-map`、`/record-to-map`
- Advanced：`/gantt-chart`、`/pitch-mode-new`、`/outliner-new`、`/zen-mode-new`、`/quick-entry-for-mac-new`、`/map-shot-new`、`/skip-non-working-days`、`/zone`、`/web-clipper`

一手（官网功能页）：`https://xmind.com/structure`、`https://xmind.com/ai`、`https://xmind.com/project-management`、`https://xmind.com/collaboration`、`https://xmind.com/integration`、`https://xmind.com/download`。

> 注：`web_search` 在本机配置下不可用，全部抓取均为直接 URL 的 HTTP 请求（`web_fetch` 会被页面导航栏挤占而截断正文，实际改用 node `https` 直连 + 正文切片，切片区间为页面 `esc` 标记之后、页脚 `Products` 之前）。

### 1.3 证据分级（全文通用）

- **【包】**：安装包资源字符串 / 图片资源 / 命令注册表，一手但属实现细节，用户可见性需结合界面判断。
- **【档】**：官方用户指南正文，一手且面向用户。
- **【推】**：由上述两类证据推断，未经直接验证。

---

## 2. 功能总表

判定口径：

- **离线可用**：`是` = 不登录、不联网即可完整使用；`部分` = 核心可用但某环节需账户/网络；`否` = 依赖账户或云服务。
- **NewMind v1**：`有` / `部分` / `无`，基线为当前 v1（向右逻辑图、单画布、纯文本主题+软换行、纯文本备注、分支顺序四色、折叠、撤销重做、单选+方向键、缩放平移适应、专用 `.md` 格式、严格校验）。
- **差距等级**：`P0` 核心编辑 / `P1` 视图与样式 / `P2` 文件互通 / `P3` 高级或不宜移植 / `排除` 云端协作与 AI。

### 2.1 Getting Started

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| What Is Xmind / 产品定位 | 启动页与官网强调「全功能思维导图与头脑风暴工具」，列出多结构、Outliner、Pitch、ZEN 等卖点 | 是 | 无 | 排除（文档） |
| Glossary 术语表 | 指南中用统一定义解释 File/Sheet/Topic/Branch/Relationship/Boundary/Summary/Callout/Label/Marker 等 20+ 术语 | 是 | 无 | 排除（文档） |
| Settings 设置 | 打开方式 `Ctrl+,`（Mac `Cmd+,`）；含 General、Editor、Calendar、Share、Shortcuts 五组 | 是 | 无 | P1 |
| Shortcuts 快捷键设置 | `Settings > Shortcuts`：按分类过滤、搜索命令、点输入框后按新组合改键、`Reset All` 恢复；改完立即生效无 Apply 步骤 | 是 | 无 | P1 |
| Account 账户 | `Help > Sign In` 登录；改密码/邮箱/删号需到网页端；订阅分 Free / Pro / Premium 与团队版 | 否（需网络+账号） | 无 | 排除 |

### 2.2 Xmind Basics

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Create Your First Mind Map | `File` 菜单三入口：New Blank Map / New From Template / New From Library；`Ctrl+N` 新建 | 是（模板库联网情况未证实） | 部分（在 Obsidian 内新建文件） | P2 |
| File Location | 桌面版默认存本地，可逐文件指定路径并记住「上次保存位置」 | 是 | 无（沿用 Obsidian 仓库路径） | P2 |
| Sheet 多画布 | 一个 `.xmind` 可含多画布：左下角 `+`、`Insert > New Sheet`、右键主题 `New Sheet From Topic`；可复制/重命名/删除/另存/拖动排序 | 是 | 无（单画布） | P1 |
| Structure 结构 | Structure 面板切换结构并可调方向；官方称同一导图内可对不同分支混用结构 | 是 | 部分（仅「向右逻辑图」一种） | P0 |
| Topic 主题 | 5 类主题（中心/主干/分支/浮动/概要主题）；`Enter` 加同级、`Tab` 加子级、`Ctrl+Enter` 加父级；拖拽改父子，`Alt+↑/↓` 调同级顺序 | 是 | 部分（增删改有，无父级/浮动/概要主题） | P0 |
| Text 文本 | 主题、联系线、外框、标注都可含文字；支持粗/斜/下划线/删除线/大小写，且可只对选中片段设格式（富文本） | 是 | 部分（纯文本 + 软换行） | P0 |
| Branch 分支 | Colored Branch 按配色方案分支配色、线宽渐细、折叠/展开、只显示单分支（`Ctrl+;`）、只打印/导出所选分支 | 是 | 部分（折叠有；四色为固定顺序，无仅看分支/分支导出） | P1 |
| Relationship 联系 | 任意两主题间画自定义连线，可加文字说明，可调线型/颜色/箭头；`Ctrl+Shift+R` | 是 | 无 | P1 |
| Boundary 外框 | 选中一或多个主题加外框，同分支合并为一框；可改框形状、填充、线型、外框文字 | 是 | 无 | P1 |
| Summary 概要 | 选中多个主题加概要括号，可含概要主题并继续挂子主题；拖蓝色边界调范围 | 是 | 无 | P1 |
| Callout 标注 | 给主题挂气泡批注，形状含圆角/椭圆/矩形气泡，可改填充与文字样式 | 是 | 无 | P1 |
| Label 标签 | 主题下方短标签，一主题多标签（逗号分隔）；可开 Auto Sort 按字母序；右键高亮所有同标签主题 | 是 | 无 | P1 |
| Local Image 本地图片 | `Insert > Local Image` 或拖图入主题；可拖到主题上下方、手动缩放、`Reset Size` 复原 | 是 | 无 | P1 |
| Smart Guideline 智能辅助线 | 拖动主题时显示对齐参考线；`Preferences > Smart Guideline > Always Display` 常显 | 是 | 无 | P3 |
| Floating Topic 浮动主题 | 双击空白 / `Insert > Floating Topic` / 右键空白创建；可自由摆放、加子主题、被联系线连接、被 Zone 分组 | 是 | 无 | P1 |

### 2.3 Enriching a Topic

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Marker 标记 | 优先级/进度/旗帜/星标/箭头/符号等内置组，桌面版可自建标记组与自定义图标；`Ctrl+1~7` 直取优先级 | 是 | 无 | P1 |
| Sticker and Illustration | 近 500 个内置贴纸/插画，可拖到主题；也可从 Marker 面板进入 | 是 | 无 | P3 |
| Note 备注 | 富文本备注，支持有序/无序列表与粗体/斜体/下划线；`Ctrl+Shift+N` 打开 | 是 | 部分（纯文本备注） | P0 |
| Audio Note 语音备注 | 桌面版录音，以子主题形式呈现；可播放、右键 `Save As` 存本地；含录音的主题不支持插链接 | 是（需麦克风） | 无 | P3 |
| Link 链接 | 四类：网页（`Ctrl+K`）、主题（可跨画布跳转）、本地文件、本地文件夹 | 是（本地链接不联网） | 无 | P2 |
| To-Do 待办 | 主题加勾选框，有子待办时显示环形进度；右键 `Highlight Completed/Uncompleted` 过滤；官方标注为 Pro 功能 | 部分（Pro 订阅解锁） | 无 | P3 |
| Task 任务 | 任务面板可设 Progress / Priority / Duration / Start & Due / Dependencies / Assignee，并控制主题上显示哪些字段 | 是 | 无 | P3 |
| To-Do 与 Task 的区别 | 官方说明 2026 年度版把旧 Task 与 Planned Task 重构为 To-Do（轻量勾选）与 Task（完整任务）两套体系 | 是 | 无 | 排除（说明页） |
| Export Task | `Export > Excel (Task)` 导出 CSV（Task ID = Topic ID，依赖写成 `topicIdFS`），`Export to Calendar` 导出 ICS | 是 | 无 | P3 |
| Numbering 编号 | 给主题加序号，位于标记与文字之前、与文字居中对齐、颜色随文字色；支持阿拉伯/罗马/字母大小写与分级编号 | 是 | 无 | P1 |
| Attachment 附件 | 插入任意文件或另一个 `.xmind`，成为新主题；点击时经授权保存到本地并用系统默认程序打开 | 是 | 无 | P2 |
| Equation 公式 | `Insert > Equation` 输入 LaTeX（数学与化学），以 SVG 渲染；双击编辑、拖框调大小 | 是 | 无 | P2 |
| Floating Toolbar 浮动工具栏 | 选中对象时旁边出现快捷工具条；`Settings > Editor > When topic is selected` 三档 Always / Click Again / Never | 是 | 无 | P1 |
| Add Topic Button | 选中单个主题时旁边出现 1~2 个 `+`，一键加子主题/同级主题；可显示/隐藏/关闭 | 是 | 无 | P1 |

### 2.4 Styling

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Style 样式面板 | 右侧 Format 面板改主题形状（官方称最多 31 种）、填充/边框、文字、分支；联系线/外框/概要/标注各有独立样式区 | 是 | 部分（形状与配色固定） | P1 |
| Quick Style 快速样式 | Very Important / Important / Cross Out / Default 四档，一键套用语义化样式（`Shift+Alt+1/2/3/0`） | 是 | 无 | P1 |
| Copy/Paste Style | 右键 `Copy Style` → 目标右键 `Paste Style`；`Ctrl+Alt+C` / `Ctrl+Alt+V`；`Reset Style`（`Ctrl+Alt+0`）复位 | 是 | 无 | P1 |
| Update Style | `Format > Style > Update` 可 `Update to All Level x Topics` 或 `Update to All Subtopics` 批量下发 | 是 | 无 | P1 |

### 2.5 Global Format

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Skeleton 骨架 | 骨架 = 结构 + 主题形状 + 分支线 + 整体样式的成套组合，切换即改全图布局与样式 | 是 | 无 | P1 |
| Color Theme 配色方案 | 预设配色；可在 Map 面板点 `+` 自建（加 6 色生成并逐色修改） | 是 | 部分（固定四色循环） | P1 |
| Background Color 背景色 | 点画布空白 → `Format > Map > Background Color`，支持十六进制；按背景深浅自动调文字色 | 是 | 无 | P1 |
| Global Font 全局字体 | Map 面板统一全图字体，含 CJK 字体与「默认 CJK 字体」设置 | 是 | 部分（继承 Obsidian 字体） | P1 |
| Branch Line Width 分支线宽 | 全局调分支线粗，可开由粗到细的渐变（taper） | 是 | 部分（固定线宽 4） | P1 |
| Map Style 导图样式 | Auto Balance Map（自动平衡两侧）、Compact Map（更紧凑）、Justify Topic Alignment（同层等宽） | 是 | 无 | P1 |
| Advanced Layout 高级布局 | Branch Free-Positioning（自由拖分支，仅 Mind Map 结构）、Flexible Floating Topic、Topic Overlap（允许重叠） | 是 | 无 | P3 |
| Custom Themes 自定义主题 | `Tools > Create/Customize Theme` 或 Format 面板创建；可保存/套用/重命名/复制/删除/导入导出 | 是 | 无 | P3 |

### 2.6 Browsing and Viewing

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Fold/Unfold Subtopic | `Ctrl+/` 折叠当前主题子分支，`Ctrl+Alt+/` 折叠全部；折叠后显示子主题数，点数字展开；可按层级 1~9 折叠 | 是 | 部分（仅折叠单个，无按层/全部/数字徽标） | P1 |
| Find and Replace | `Ctrl+F` 打开导航面板查找，可展开为查找替换，支持 Whole Words、Match Case 与范围选择 | 是 | 无 | P1 |
| Topic Filtering | 按 Marker / Label / Task 过滤：右键 `Highlight Relevant Topics`，其余主题隐藏或半透明 | 是 | 无 | P3 |
| View All Notes | 把所有备注汇总到一处浏览，点条目跳回对应主题 | 是 | 无 | P2 |
| Zoom In/Zoom Out | 右下角百分比缩放，`Ctrl+滚轮`，`Ctrl+=` / `Ctrl+-` / `Ctrl+0`（实际大小） | 是 | 部分（有缩放，无百分比控件/快捷键） | P1 |
| Topic Count | 右下角实时显示主题数，点开看主题数/词数/字符数统计 | 是 | 无 | P3 |
| Navigation Panel | 导航面板集中承载查找、备注、Marker & Label、Topic 等入口 | 是 | 无 | P3 |
| Show Branch Only | `Ctrl+;` 只显示当前分支，左上角 `Show Full Content` 或再按 `Ctrl+;` 退出 | 是 | 无 | P2 |

### 2.7 Working with Files

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Import 导入 | `File > Import` 支持 EdrawMind、MindManager、FreeMind、MindNode、Word(DOCX)、Markdown、OPML、TextBundle 等 | 是 | 无 | P2 |
| Export 导出 | `File > Export` 支持 PNG / JPEG / SVG / PDF / Markdown / Word / Excel / PowerPoint / OPML / TextBundle（locale 文案称「10 种格式」） | 是 | 无 | P2 |
| 导出选项 | 可选导出当前画布或整个文件、多倍率图片（最高 300%）、透明背景、保留背景色/水印、是否含 Outliner/Pitch 版式 | 是 | 无 | P2 |
| Save File 保存 | `Ctrl+S` / `Ctrl+Shift+S` 另存；官方明确说明「不做自动保存，需手动保存」 | 是 | 部分（由 Obsidian 保存机制承担） | P2 |
| Merge Xmind Files | `Tools > Merge Xmind Files`：合并为多画布（可生成 Map of Content）或并入当前画布 | 是 | 无 | P3 |
| Set Password | `File > Set Password` 给 `.xmind` 设密码与提示，忘记密码无法恢复 | 是 | 无 | 排除（格式级加密，不宜在插件内做） |
| File Cache 文件缓存 | 自动备份编辑中的 `.xmind`，断电后可 `File > File Cache > Retrieve` 恢复，也可清缓存 | 是 | 无 | P3 |
| Print 打印 | `Ctrl+P` 打印，可设内容、纸张、布局（横/纵）、缩放、背景色；可只打印所选分支 | 是 | 无 | P2 |
| Print Branch / Export Branch To | 右键分支 → `Print Branch` 或 `Export Branch To…`（PNG/SVG/PDF/Markdown）只输出该分支 | 是 | 无 | P2 |
| Sharing to Xmind Gallery | 上传到 Xmind Share 生成链接，或分享到博客/社交/邮件/Evernote；上传后只可下载不可编辑 | 否（需账号+网络） | 无 | 排除 |
| Markdown to Mind Map | `File > Import > Markdown (.md)` 解析 md 成导图（首行或文件名为中心主题）；也可把 Markdown 文本直接粘到画布自动解析 | 是 | 无（NewMind 自有 `.md` 结构，不解析大纲） | P2 |

### 2.8 Sharing and Collaborating（全部排除）

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Sharing & Collaborating | 网页端邀请协作者（Email 邀请 / 复制链接），设置 Editor/Viewer 权限；免费版仅可只读分享，实时协作需 Premium/Business | 否 | 无 | 排除 |
| Comment 评论 | 画布或主题上发评论，`@` 提及成员，可编辑/删除/预览，形成讨论串 | 否 | 无 | 排除 |
| Team Management 团队 | 左侧栏 `New Team` 建团队，邮件或链接邀请成员，可多团队共存 | 否 | 无 | 排除 |
| Space 空间 | 团队下的子工作区，按项目/部门组织，可建多个且不额外收费；默认私有 | 否 | 无 | 排除 |
| SSO 单点登录 | 企业版功能：验证域名后可用公司凭据登录 Xmind | 否 | 无 | 排除 |

### 2.9 Mind Mapping with Xmind AI（全部排除）

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Xmind Agent | 对话式建图/改图：从想法或素材生成、问答、重排分支、做项目计划、调布局样式、管理画布、对接 Notion | 否 | 无 | 排除 |
| Create with AI | 用一句描述、文本、文件、网页或 YouTube 链接生成可编辑导图/工作分解/待办 | 否 | 无 | 排除 |
| Grow Ideas | 对选中主题做 AI 扩展，Auto 或按提示词生成新分支 | 否 | 无 | 排除 |
| AI Work Breakdown | 把项目想法生成含子任务、优先级、时间线的结构化计划 | 否 | 无 | 排除 |
| AI-generated To-Do | 一键把导图整理成待办清单式导图 | 否 | 无 | 排除 |
| Pitch Video | 把导图转成结构化短视频，可调画幅、时长、主题 | 否 | 无 | 排除 |
| Image to Mind Map | 上传图片（JPG/PNG ≤10MB）生成导图，无文字图片也可 | 否 | 无 | 排除 |
| ChatGPT Plugin | 在 ChatGPT 内连接 Xmind 账号后创建/查找/读取/编辑导图 | 否 | 无 | 排除 |
| MCP Server | 通过 MCP 把 Xmind 接到 Claude / Codex 等助手，用对话读写导图 | 否 | 无 | 排除 |
| Skill & CLI | 提供 CLI 与 Skill 让 Codex/Claude Code/Cursor 等直接创建、读取、编辑本地 `.xmind` | 否（需下载与配置） | 无 | 排除（但可作为 P2 互通的技术参考） |
| Remove Image Background | 右键图片 `Remove Background` 抠图并替换原图 | 否 | 无 | 排除 |
| Map Refine | 右键空白 `Map Refine`，AI 补全并重排整图，可加提示词 | 否 | 无 | 排除 |
| Data Masking | 一键把敏感文本替换为 `***` 后再分享 | 否 | 无 | 排除 |
| Make Image | 按主题与上下文生成图片提示词并出图，插入主题 | 否 | 无 | 排除 |
| Thinking | AI 深度思考模式，思考过程可加为备注 | 否 | 无 | 排除 |
| Brainstorming Hub | 5 种 AI 头脑风暴模式，结束后一键成图 | 否 | 无 | 排除 |
| Integration | 网页端接入 Dropbox / Google Drive / OneDrive 与 Slack | 否 | 无 | 排除 |
| Reorganize Mind Map | 右键 `Reorganize`，AI 重排散乱导图（Auto 或按提示） | 否 | 无 | 排除 |
| Quick Explain | 右键 `Explain` 就选中主题在站内检索并生成解释，可存为备注 | 否 | 无 | 排除 |
| Draw to Map | iPad 上手绘草图经 AI 转成可编辑导图 | 否 | 无 | 排除 |
| Record to Map | 录音实时转写并整理成导图（iOS/iPadOS 26+ 且支持 Apple Intelligence 的设备） | 否 | 无 | 排除 |

### 2.10 Exploring Advanced Features

| 功能 | XMind 26 用户可见行为 | 离线可用 | NewMind v1 | 等级 |
| --- | --- | --- | --- | --- |
| Gantt Chart 甘特图 | `View > Gantt Chart` 或工具栏图标切到甘特视图；拖时间条改工期、拖进度条改进度，依赖任务自动顺延，改动与导图双向同步（locale 提示编辑需订阅） | 部分（查看可离线，编辑需订阅） | 无 | P3 |
| Pitch Mode 演说 | 一键把导图变幻灯片演示；支持窗口演示、全屏、演讲者视图、多主题、多画幅，可把单个主题当一页 | 是 | 无 | P3 |
| Outliner 大纲 | `View > Outliner` 或右下角切换到线性大纲，`Indent/Outdent` 调层级；桌面版仅支持本地文件 | 是 | 无 | P2 |
| ZEN Mode 专注模式 | 隐藏大部分界面元素全屏写作；可选 Light/Dark/Ultra Light/Ultra Dark；可查快捷键表、看今日创作时长 | 是 | 无 | P3 |
| Quick Entry（仅 Mac） | 菜单栏常驻图标，随手记想法后一键成图；可设开机启动 | 否（仅 macOS） | 无 | 排除 |
| Map Shot 截图 | `Tools > Map Shot`（Windows `F7`）框选导图截图，可加画框、阴影、"Presented with Xmind" 标签 | 是 | 无 | P2 |
| Skip Non-Working Days | 任务面板开启后排除周末/节假日，可自定义每周工作日与例外日 | 是 | 无 | P3 |
| Zone 专区 | 在浮动主题周围划独立区域，可单独编辑/重排/导出/打印/折叠，不影响其余内容 | 是 | 无 | P3 |
| Xmind Web Clipper | Chrome 扩展，按 Outline / TL;DR / Page Headings 三种摘要风格把网页转成导图，需登录账号 | 否 | 无 | 排除 |

---

## 3. 重点深挖

### 3.1 结构（Structure）

1. 官方用户指南的结构清单只有 9 类【档】：Mind Maps、Logic Chart、Brace Map、Tree Chart、Org Charts、Timeline、Fishbone、Matrix、Tree Table，且可在 Structure 面板里调方向。
2. 安装包 `/static/assets/images/structures/normal/` 下实际有 **30 个结构图标**【包】：`balanced-map-clockwise`、`brace-left`、`brace-right`、`fishbone-l`、`fishbone-r`、`grid`、`logic-left`、`logic-right`、`map`、`matrix-column`、`matrix-row`、`org-down`、`org-up`、`timeline-h`、`timeline-h-rtl`、`timeline-h-off-axis`、`timeline-h-off-axis-rtl`、`timeline-v`、`tree-balanced`、`tree-balanced-btt`、`tree-left`、`tree-left-aligned`、`tree-left-btt`、`tree-map`、`tree-right`、`tree-right-aligned`、`tree-right-bbt`、`tree-right-btt`、`tree-table`、`tree-table-column`、`tree-table-row`。
3. 30 与 9 的差异解释【推】：9 是「结构族」，30 是「族 × 方向/变体」。locale 里能一一对上：Logic Chart (Left/Right)、Tree Chart (Left/Right)、Org Chart (Up to Down / Down to Up)、Timeline Horizontal / Vertical、Fishbone (Left/Right Headed)、Matrix (Column/Row)、Brace Map (Left/Right)、Tree Table (Column/Row)、Balanced Map (Clockwise/Anticlockwise/Up to down)、Grid Structure。
4. 同一导图可对不同分支使用不同结构（官方 What Is Xmind 与 Structure 页均提到「mixed structures in a single map」）【档】。
5. 智能布局相关的用户可见开关集中在三处：
   - **Map Style**【档】：Auto Balance Map（自动平衡中心主题两侧高度）、Compact Map（更紧凑）、Justify Topic Alignment（同层主题等宽）。
   - **Advanced Layout**【档】：Branch Free-Positioning（自由拖动分支，仅 Mind Map 结构可用）、Flexible Floating Topic（浮动主题任意摆放）、Topic Overlap（允许主题重叠）。
   - **Skeleton**【档】：把「结构 + 主题形状 + 分支线 + 整体样式」打包，切换即整体换装；与 Structure 的区别是 Skeleton 影响全图样式而不只是布局。
6. 画布级样式共 13 项（Sheet 页）【档】：Replace Skeleton、Modify Color Theme、Background Color、Global Font、Branch Line Width、Colored Branch、Auto Balance Map、Compact Map、Justify Topic Alignment、Branch Free-Positioning、Flexible Floating Topic、Topic Overlap、Adjust CJK Font。
7. 结构相关的快捷键只在「折叠层级」上有默认值：`Alt+Ctrl+1~9` 折叠/展开到第 n 层【包：`editor.toggleBranchLevelOne..Nine`】。
8. 对 NewMind 的含义：结构不是「一个枚举值」而是「族 + 方向 + 布局开关」三维组合；NewMind v1 只实现了 `logic-right` 一个点。

### 3.2 富文本（Text）

1. 可含文字的元素是「除 Label 之外的全部元素」——主题、Relationship、Callout、Boundary 的文字都算 Text；矩阵结构里的 Row 被归为 Label 而非 Text【档】。
2. 编辑入口三种【档】：双击（默认替换全文，已编辑过则追加）、空格键（进入编辑）、单击直接输入。
3. 字符级样式【档】：Bold、Italic、Underline、Strikethrough、大小写（Uppercase / Lowercase / Capitalize）——命令注册表里分别对应 `editor.boldText`、`italicText`、`underlineText`、`strikethroughText`、`uppercaseText`、`lowercaseText`、`capitalizeText`【包】。
4. 段落级：字体、字号（`Shift+Ctrl+.` 增大 / `Shift+Ctrl+,` 减小）、颜色、对齐（左/中/右）【档+包：`editor.alignTextLeft/centerText/alignTextRight`】。
5. 富文本能力的关键是「选中主题内部分文字后单独设格式」，官方明确支持【档】；这决定了 XMind 的主题文本本质是富文本，而非纯文本。
6. 换行：`Shift+Enter` 软换行（同主题内换行不产生新主题）；主题宽度可拖拽或用 Format 面板输入数值，`Fit` 一键复位【档】。
7. 批量：多选（框选或 `Select Multiple Topics`）后统一调格式；或用 `Update to All Level x Topics` / `Update to All Subtopics` 下发【档】。
8. 清空文字：右键 `Clear Text`（`editor.clearText`），与删除主题区分开【档+包】。
9. 备注（Note）是独立富文本区，支持有序/无序列表与粗斜下划线，`Ctrl+Shift+N` 打开【档】。

### 3.3 Topic 操作

1. 主题类型 5 种【档】：Central Topic（唯一）、Main Topic、Subtopic、Floating Topic、Summary Topic。
2. 创建：`Enter` 加同级（`editor.addTopic`）、`Tab` 加子级（`addSubTopic`）、`Ctrl+Enter` 加父级（`addParentTopic`）、`Shift+Enter` 在选中主题前插入同级（`addTopicBefore`）、双击空白加浮动主题（`addFloatingTopicByDragging`）【包+档】。
3. 删除：`Delete` 删除主题及其子树；`Ctrl+Delete` 只删当前主题、子主题上提（`editor.deleteSingleTopic`）【包+档】。
4. 层级调整：拖拽改父子；`Alt+↑/↓/←/→` 与相邻同级交换位置（`exchangeSiblingTopicUp/Down/Left/Right`）；`Alt+Ctrl+↑/↓` 移到同级最前/最后（`moveTopicToTop/Bottom`）【包】。
5. 浮动主题：三种创建方式；可用 `Flexible Floating Topic` 开关控制是否自由摆放；关掉后可在普通主题与浮动主题之间拖拽互转；可被 Relationship 连线、被 Zone 分组【档】。
6. 概要（Summary）：选中一或多个主题加括号，同分支合并、不同分支各自分配；中心主题与「多个浮动主题」不能加概要；概要主题可继续 `Tab` 加子主题【档】。
7. 外框（Boundary）：同分支多主题合并为一框；中心主题与多个浮动主题不能加外框；可拖蓝色边界调覆盖范围；外框本身可写字【档】。
8. 联系线（Relationship）：四种添加方式（工具栏、连点两主题、先多选两主题、快捷键 `Ctrl+Shift+R`）；在空白处落点会自动新建浮动主题并连线；圆形端点控连接位置、方形控制点控线形，手动拖过后不再自动吸附；可开 `Line Color Follows Topic`【档】。
9. 标注（Callout）：`Insert > Callout`，三种气泡形状，可改填充与文字样式，`Reset Style` 复位【档】。
10. 主题宽度与位置：可拖拽改宽度、Format 面板输入数值、`Fit` 复位；`Go to Central Topic`（`Ctrl+R`）回到中心主题【档+包】。

### 3.4 标记 / 贴纸 / 编号 / 待办 / 任务

1. Marker【档】：内置组含 priority、task progress、flags、stars、arrows、symbols 等；桌面版可自建标记组与自定义图标；`Ctrl+1~7` 直接打优先级标记；换到不同组会整组替换。
2. Sticker / Illustration【档】：近 500 个内置素材，可拖拽插入；从 Marker 面板也可进入。
3. Numbering【档】：位置在「标记之前、主题文字之前」，与文字居中对齐、颜色随文字色；支持阿拉伯数字、罗马数字、字母大小写、分级编号（Tiered）、从当前重新开始（Start From Begin），也可设为 None。
4. To-Do【档】：轻量勾选框；有子待办时以环形进度显示；`Ctrl+Alt+T` 添加；右键可 `Highlight Completed/Uncompleted` 过滤；官方标注为 **Pro 功能**。
5. Task【档】：完整任务对象，字段为 Progress、Priority、Duration、Start & Due Dates、Dependencies、Assignee；可控制主题上显示「任务详情」还是「创建者」；面板 `Remove` 删除。
6. 任务体系重构【档】：2026 年度版把旧 Task 与 Planned Task 合并为 To-Do（个人轻量）与 Task（项目级）两套，官方声明「不删功能、不降级」。
7. 任务导出【档】：`Export > Excel (Task)` 出 CSV（Task ID = Topic ID；Task path 用 `/` 分隔；依赖写成 `topicId` + 类型如 `abc123FS`；多值用逗号+空格分隔）；`Export to Calendar` 出 ICS（仅含有开始日期的任务）。
8. 甘特联动【档】：甘特视图里拖时间条/进度条会同步回导图；locale 有「Upgrade your subscription plan to enable Gantt chart editing」提示，说明**编辑**属订阅能力。

### 3.5 图片 / 附件 / 音频 / 公式

1. 本地图片【档】：`Insert > Local Image`（`Shift+Ctrl+I`）或拖拽；可放在主题上/下方，可手动缩放，`Reset Size` 复原，可旋转（`editor.rotateImageLeft`）；locale 限制「Image size limit: 10MB」。
2. 附件【档】：可插入任意格式文件或另一个 `.xmind`，插入后**变成一个新主题**；点击时经用户授权落盘并用系统默认程序打开；locale 限制「Attachment size limit: 10MB」。
3. 语音备注【档】：桌面版录音，以子主题呈现；可播放、右键 `Save As`；含录音的主题不支持插链接。
4. 公式【档】：LaTeX 数学与化学公式，`Insert > Equation`，以 SVG 渲染；双击编辑、拖框改大小；编辑面板内可查支持命令。
5. 链接【档】：网页（`Ctrl+K`）、主题（同画布跳转、跨画布跳转）、本地文件、本地文件夹；locale 有「Up to $1 links supported」的数量上限文案（具体数值未证实）。
6. 图片 AI 能力（抠图 `Remove Background`、`Make Image`）属云端，已归入排除项【档】。

### 3.6 查找替换 / 过滤 / 笔记总览 / 主题计数

1. 查找替换【档】：`Ctrl+F`（`workbench.toggleFindAndReplace`）打开导航面板；可展开 Find & Replace、Whole Words、Match Case，并可选搜索范围（当前画布/整个文件）。
2. 主题过滤【档】：按 Marker / Label / Task 定位，右键 `Highlight Relevant Topics`（或任务上的 `Highlight Completed/Uncompleted Task`），其余内容隐藏或半透明；入口也在 `View > Navigation Panel > Marker & Label`。
3. 查看所有笔记【档】：`View > Navigation Panel > Note` 汇总全部备注，点条目跳回主题。
4. 主题计数【档】：右下角常显主题数，点开看主题数 / 词数 / 字符数；可 `Show Topic Count` 隐藏。
5. 导航面板【包+档】：命令注册表里成组出现 `Show Navigation Panel - Marker & Label / Note / Topic`，说明导航面板是统一容器而非独立功能。

### 3.7 多 Sheet

1. 一个 `.xmind` 可含多个画布（Sheet），这是文件级能力而非视图级【档】。
2. 新建三条路径：左下角画布名旁 `+`、`Insert > New Sheet`（`Ctrl+Alt+N`）、右键主题 `New Sheet From Topic`（把该分支变成新画布）【档+包】。
3. 画布管理：下拉菜单可 Copy / Rename / Delete / Duplicate；`Save Sheet As…` 单独另存为新文件；可拖动排序；`Ctrl+Shift+[` / `]` 切换上/下一个画布【档+包】。
4. 每个画布有独立的 13 项样式（见 3.1 第 6 条），即「样式作用域 = 画布」【档】。
5. 免费版限制：locale 多处文案「Free plan users can create up to 3 sheets per map. Upgrade to Pro+ for unlimited sheets.」——**每图最多 3 个画布**（订阅后无限）【包】。
6. 导出时可选「当前画布」或「整个文件（所有画布）」【档】。

### 3.8 导入导出格式清单

导入（`File > Import`）【档】：

| 来源 | 格式 |
| --- | --- |
| 思维导图工具 | EdrawMind、MindManager、FreeMind、MindNode |
| 文档 | Word（仅 DOCX）、Markdown（.md） |
| 结构化文本 | OPML、TextBundle |
| 其他 | PDF、Excel（locale 出现，具体行为未证实） |

导出（`File > Export`）【档+包】：

| 类别 | 格式 |
| --- | --- |
| 图片 | PNG、JPEG、SVG（可选多倍率最高 300%、透明背景） |
| 文档 | PDF（可选导出导图 / Outliner / Pitch 版式；可选保留背景与水印）、Word、Excel、Markdown、TXT |
| 演示 | PowerPoint（Pitch）、Pitch Video |
| 结构化 | OPML、TextBundle |
| 任务 | Excel (Task) → CSV、Calendar → ICS |
| 分支/专区 | Export Branch To…（PNG/SVG/PDF/Markdown/Word/Excel/PPT/OPML/TextBundle）、Export Zone to…（同族格式） |

补充：命令注册表里可读出成对的导出命令，证明「整图导出」与「分支/专区导出」是两套实现——`workbench.exportPng1/exportJpeg/exportSvg1/exportPdf/exportMd/exportWord/exportExcel/exportOPML/exportTextBundle/exportPowerPoint` 与 `workbench.exportBranch*`、`workbench.exportZone*`【包】。

### 3.9 打印 / 导出图片 / Map Shot

1. 打印【档】：`Ctrl+P`；可设打印内容（画布/大纲）、纸张、布局（横/纵）、缩放、背景色；大图建议按分支打印。
2. 打印分支【档】：右键分支 `Print Branch`，只输出该分支（`workbench.exportBranchPdf` 旁即 `printBranch`）【包】。
3. 导出图片【档】：PNG/JPEG/SVG 三选，可选倍率与透明背景；导出范围可选当前画布/整个文件/所选分支/专区。
4. Map Shot【档】：`Tools > Map Shot`（Windows `F7`），框选后加画框（厚度/颜色）、阴影、"Presented with Xmind" 标签，可选 1:1 或自定义比例。
5. 与 NewMind 的差异：v1 完全没有位图导出通道，只有 SVG 渲染器。

### 3.10 ZEN / Outliner / Pitch / Gantt / Zone / Quick Entry / Web Clipper

1. ZEN Mode【档】：`Ctrl+Alt+F`（`workbench.toggleZenMode`）进入；隐藏大部分界面；外观 Light/Dark/Ultra Light/Ultra Dark；可开快捷键列表、看「Today in ZEN」创作时长、用快捷键唤出搜索。
2. Outliner【档】：`View > Outliner` 或 `Ctrl+Shift+M`（`workbench.switchToMapOrOutliner`）；线性大纲里 `Indent/Outdent` 调层级、`Enter` 加同级；**桌面版仅支持本地文件**（云端文件不支持）。
3. Pitch Mode【档】：`Ctrl+Alt+P` 进入；支持全屏、窗口演示（`enterPitchModeWindowed`）、演讲者视图（`enterPitchPresenterViewMode`）；可换主题（Dark/Light 等）、调画幅比例、把单个主题当一页。
4. Gantt Chart【档】：`Ctrl+Alt+G`（`workbench.openGanttChart`）；与导图双向同步；拖时间条改工期、拖进度条改进度、依赖自动顺延；locale 有「Gantt Chart Unavailable」「甘特图增强」等提示，**编辑能力受订阅限制**。
5. Zone 专区【档】：`Ctrl+Alt+Z`（`editor.createZone`）；只能包住浮动主题及其子主题（中心主题及其子主题不能进 Zone）；可折叠、自动调整大小、复制、只删区域、清空内容、置顶/置底、导出、打印。
6. Quick Entry【档】：仅 macOS，菜单栏常驻，随手记录后一键成图，可设开机启动。
7. Web Clipper【档】：Chrome 扩展，三种摘要风格（Outline / TL;DR / Page Headings）把网页转导图，需登录 Xmind 账号。

### 3.11 快捷键总表

命令注册表共 **147 条可自定义命令，分 11 个分类**【包】：Adjust Map & View（23）、Edit Text & Style（18）、Export（9）、General（29）、Insert Topics & Elements（30）、Navigation（4）、Numbering（3）、Other（3）、Select & Move（13）、Tools & Others（13）、以及若干无分类项。

以下为有默认键的组合（Windows 写法；Mac 把 `Ctrl` 换 `Cmd`、`Alt` 换 `Option`）。来源：`【包】` 为渲染层命令注册表实际 accelerator，`【档】` 为官方指南明文；两者冲突处已标注。

| 分类 | 动作 | 快捷键 | 来源 |
| --- | --- | --- | --- |
| 插入 | 加同级主题 | `Enter` | 包+档 |
| 插入 | 加子主题 | `Tab` | 包+档 |
| 插入 | 加父主题 | `Ctrl+Enter` | 包+档 |
| 插入 | 在选中主题前插入同级 | `Shift+Enter` | 包 |
| 插入 | 插入自由主题 | 双击空白（无默认键） | 档 |
| 插入 | 联系线 | `Ctrl+Shift+R` | 包+档 |
| 插入 | 外框 | `Ctrl+Shift+B` | 包（指南写 Windows `Ctrl+B`，**冲突**） |
| 插入 | 概要 | 无默认键（可自定义） | 档 |
| 插入 | 标注 | 无默认键（可自定义） | 档 |
| 插入 | 备注 | `Ctrl+Shift+N` | 包+档 |
| 插入 | 标签 | `Ctrl+Shift+L` | 包 |
| 插入 | 链接（网页） | `Ctrl+K` | 包+档 |
| 插入 | 本地图片 | `Ctrl+Shift+I` | 包 |
| 插入 | 待办 | `Ctrl+Alt+T` | 包 |
| 插入 | 优先级标记 1~7 | `Ctrl+1` ~ `Ctrl+7` | 包 |
| 插入 | 只保留文本粘贴 | `Ctrl+Shift+-` | 包 |
| 文本 | 编辑主题文字 | 空格（或 `F2`） | 包+档 |
| 文本 | 粗体 / 斜体 / 下划线 | `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | 包+档 |
| 文本 | 增大 / 减小字号 | `Ctrl+Shift+.` / `Ctrl+Shift+,` | 包 |
| 文本 | 软换行 | `Shift+Enter` | 档 |
| 样式 | 快速样式 很重要/重要/划掉/默认 | `Shift+Alt+1` / `2` / `3` / `0` | 包 |
| 样式 | 拷贝 / 粘贴 / 复位样式 | `Ctrl+Alt+C` / `Ctrl+Alt+V` / `Ctrl+Alt+0` | 包 |
| 样式 | 更新样式到同类型主题 | `Alt+Ctrl+U` | 包 |
| 选择 | 选中全部 | `Ctrl+A` | 包 |
| 选择 | 方向键上下左右导航 | `↑ ↓ ← →` | 包+档 |
| 选择 | 扩选 | `Shift+↑/↓/←/→` | 包 |
| 选择 | 回到中心主题 | `Ctrl+R` | 包+档 |
| 移动 | 与相邻同级交换 | `Alt+↑/↓/←/→` | 包 |
| 移动 | 移到同级最前 / 最后 | `Alt+Ctrl+↑` / `Alt+Ctrl+↓` | 包 |
| 删除 | 删除主题及子树 | `Delete` / `Backspace` | 包+档 |
| 删除 | 只删当前主题 | `Ctrl+Delete` | 包+档 |
| 视图 | 折叠/展开子分支 | `Ctrl+/` | 包+档 |
| 视图 | 折叠/展开全部子分支 | `Ctrl+Alt+/` | 包+档 |
| 视图 | 折叠到第 1~9 层 | `Alt+Ctrl+1` ~ `Alt+Ctrl+9` | 包 |
| 视图 | 只看当前分支 | `Ctrl+;` | 包+档 |
| 视图 | 放大 / 缩小 / 实际大小 | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 包 |
| 视图 | 适应画布 | 无默认键（`editor.fitMap`） | 包 |
| 视图 | 显示/隐藏智能辅助线 | 无默认键（`toggleShowGuideline`） | 包 |
| 视图 | 切换 导图/大纲 | `Ctrl+Shift+M` | 包 |
| 视图 | 主题面板 | `Ctrl+]` | 包 |
| 视图 | ZEN 模式 | `Ctrl+Alt+F` | 包 |
| 视图 | Pitch 模式 | `Ctrl+Alt+P` | 包 |
| 视图 | 甘特图 | `Ctrl+Alt+G` | 包 |
| 视图 | 创建专区 | `Ctrl+Alt+Z` | 包 |
| 画布 | 新建画布 | `Ctrl+Alt+N` | 包 |
| 画布 | 上一个 / 下一个画布 | `Ctrl+Shift+[` / `Ctrl+Shift+]` | 包 |
| 标签页 | 新建 / 下一个 / 上一个 | `Ctrl+T` / `Ctrl+Tab` / `Shift+Ctrl+Tab` | 包 |
| 标签页 | 显示/隐藏标签栏 | `Ctrl+Shift+T` | 包 |
| 文件 | 新建 / 打开 / 保存 / 另存 / 打印 | `Ctrl+N` / `Ctrl+O` / `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+P` | 包+档 |
| 文件 | 查找替换 | `Ctrl+F` | 包+档（指南另写 Mac `⇧+F`，疑为笔误） |
| 编辑 | 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y`（另有 `Cmd+Shift+Z`） | 包+档 |
| 编辑 | 剪切 / 拷贝 / 粘贴 / 复制对象 | `Ctrl+X` / `Ctrl+C` / `Ctrl+V` / `Ctrl+D` | 包 |
| 编辑 | 设置 / 快捷键设置 | `Ctrl+,` | 档 |
| 编辑 | 打开首选项（旧路径） | `Ctrl+Shift+P` | 档 |
| 截图 | Map Shot | `F7` | 档 |
| 其他 | 显示快捷键列表（Key Assist） | 无默认键（`Show Keyboard Shortcuts`） | 包 |

补充：设置页 `Settings > Shortcuts` 支持按分类过滤与搜索命令，改键流程为「点输入框 → 按新组合 → Apply」，`Reset All` 恢复默认；同一组合内每种键只能用一次；**快捷键自定义仅桌面版**提供【档】。

### 3.12 设置项清单

- General【档】：Appearance（跟随系统/亮/暗）、Toolbar buttons effect、Language（12 种 UI 语言）、Week starts on Monday、Check spelling、Start Quick Entry at system login、Automatically install updates、Automatically send usage statistics。
- Editor【档】：Default zoom level、Use last used skeleton & color theme、Always display Smart Guideline、Default CJK font、Show Floating Toolbar、Show Add Topic button。
- Calendar【档】：Basic Calendar、Working Days、Exceptions（节假日与调休）。
- Share【档】：Email、Evernote 连接/断开。
- Shortcuts【档】：见 3.11。

---

## 4. 差距矩阵摘要

### 4.1 P0 — 核心编辑（不做则「像思维导图」这件事不成立）

| 缺口 | 为什么是 P0 | 可离线在 Obsidian 插件内实现？ | 理由 |
| --- | --- | --- | --- |
| 富文本主题文本（局部粗/斜/下划线/删除线、字号、颜色、对齐） | XMind 主题文本本质是富文本；v1 纯文本 + 软换行在信息表达上直接落后一个量级 | **可** | 渲染层是自绘 SVG，主题文本可改为 tspan 序列 + 样式段数组；数据格式需升版本（v1 严格校验要求未知字段拒绝渲染，必须同步升 `version`） |
| 多结构（至少 树形/组织结构/时间轴/括号图/鱼骨/矩阵） | 结构是思维导图的第一性差异，v1 只有向右逻辑图 | **可** | 布局层已抽象为 `src/layout/layout-chart.ts`；新增结构 = 新增布局策略，不改渲染与文件格式主体 |
| 主题层级操作完备（加父级、拖拽改父子、同级排序） | v1 只有加同级/子级与方向键导航，重组成本高 | **可** | 纯内存树操作 + 重排，不依赖任何系统能力 |
| 富文本备注（列表、粗斜下划线） | v1 备注是纯文本 | **可** | 与主题富文本共用同一套富文本模型即可 |
| 浮动主题（自由主题） | 头脑风暴场景的刚需，也是联系线/专区的前提 | **可** | 需要坐标系从「纯树布局」扩为「树布局 + 自由坐标层」 |

### 4.2 P1 — 视图与样式

| 缺口 | 可离线实现？ | 理由 |
| --- | --- | --- |
| 联系线（Relationship） | **可** | 在 SVG 层加独立边集合，端点坐标来自主题包围盒；需处理与折叠状态的联动 |
| 外框（Boundary） | **可** | 包围盒 + 圆角矩形/形状描边即可 |
| 概要（Summary） | **可** | 与 Boundary 同源的括号几何 + 一个可编辑的概要主题 |
| 标注（Callout） | **可** | 主题旁偏移定位 + 气泡形状 |
| 标签（Label） | **可** | 主题下方附加文本行，参与布局高度计算 |
| 标记（Marker） | **可** | 图标集可内置为 SVG；Obsidian 插件可打包静态资源 |
| 编号（Numbering） | **可** | 纯文本前缀 + 序号算法（含分级/起始值） |
| 本地图片 | **可** | Obsidian 有 `app.vault.getResourcePath`；需处理缩放与布局尺寸 |
| 样式面板（形状/填充/边框/文字/分支） | **可** | 现有四色是特例，可泛化为样式对象 |
| 快速样式 / 拷贝粘贴样式 / 更新样式 | **可** | 样式对象的复制与批量下发 |
| Skeleton / 配色方案 / 背景色 / 全局字体 / 线宽与渐变 | **可** | 均为渲染参数；Skeleton = 结构 + 形状 + 线型的预设组合 |
| Map Style（自动平衡/紧凑/同层等宽） | **可** | 布局后处理 |
| 折叠增强（按层级 1~9、全部折叠、子主题数字徽标） | **可** | 现有折叠是单点实现，扩为层级集合即可 |
| 查找替换 / 仅看分支 | **可** | 文本索引 + 视图过滤 |
| 浮动工具栏 / 添加主题按钮 | **可** | 纯 UI 层 |
| 多 Sheet（多画布） | **可（代价高）** | 需文件格式升级 + 画布切换 UI + 每画布独立样式作用域 |
| 设置面板 + 快捷键自定义 | **可** | Obsidian 提供 `PluginSettingTab` 与 `addCommand({hotkeys})`；但「按组合改键」需自绘，或复用 Obsidian 自带快捷键设置（更符合平台习惯） |

### 4.3 P2 — 文件互通

| 缺口 | 可离线实现？ | 理由 |
| --- | --- | --- |
| 导出 PNG / JPEG / SVG | **可** | 现有 SVG 渲染器 → `XMLSerializer` → canvas → PNG/JPEG；Obsidian 可直接写 vault 文件 |
| 导出 PDF | **部分可** | 插件内无 PDF 引擎；可走「导出 SVG/HTML + 系统打印」，或依赖 Obsidian 打印，不能承诺与 XMind 同款版式 |
| 导出 Markdown（大纲）/ OPML / TextBundle | **可** | 纯文本序列化 |
| 导入 Markdown（大纲 → 导图） | **可** | 解析 `#`/缩进列表即可；与 v1「专用 .md」并存需要格式判别 |
| 导入/导出 `.xmind` | **可（工作量大）** | `.xmind` 是 zip + JSON；读取可行，但需覆盖结构/样式/图片资源；写入需严格对齐其 schema，风险与维护成本高 |
| 导入 Word/Excel/PDF/OPML/FreeMind/MindManager/MindNode | **部分可** | OPML/FreeMind 文本类可行；DOCX/XLSX 需解析库（体积与安全成本），PDF 不可行 |
| 打印（含按分支打印） | **部分可** | 依赖宿主浏览器打印；可生成打印专用 HTML/SVG |
| 导出 Word / Excel / PowerPoint | **部分可** | 可生成最简 OOXML/CSV；PPT 需 zip+XML 拼装，收益低 |
| 文件密码 / 文件缓存 / 合并文件 | **不宜** | 密码属格式级加密，Obsidian 生态无对应约定；缓存与合并是桌面应用级能力 |
| View All Notes / 仅看分支 | **可** | 视图过滤 |

### 4.4 P3 — 高级或不宜移植

| 缺口 | 判断 | 理由 |
| --- | --- | --- |
| 甘特图 / 任务体系（Task、To-Do、依赖、工作日日历、CSV/ICS 导出） | 不宜（P3） | 已是「项目管理软件」范畴，与 Obsidian 插件定位冲突；且 XMind 自身把编辑能力放在订阅里 |
| Pitch Mode / Pitch Video | 不宜 | 需要演示运行时与全屏窗口控制，宿主环境不支持 |
| Outliner | 可做但优先级低 | 与 Obsidian 自带大纲/列表编辑能力重叠 |
| ZEN Mode | 可做但价值低 | Obsidian 有专注模式/全屏，重复造轮子 |
| Zone 专区 | 不宜 | 依赖自由坐标与多层容器，收益低 |
| Map Shot | 可做（P3） | 画框/阴影属装饰性导出，可在导出 PNG 时顺带实现 |
| 智能辅助线 / 主题重叠 / 分支自由布局 | 不宜（P3） | 与「自动布局」哲学冲突，XMind 自己也把它们藏在 Advanced Layout 里 |
| 贴纸 / 插画（近 500 个） | 不宜 | 素材版权与包体积 |
| 音频备注 / 附件 / 公式（LaTeX） | 部分可（P3） | 附件与 LaTeX 需渲染依赖；音频需录音 API（Electron 可用但插件权限与体积成本高） |
| 自定义主题导入导出 / 合并文件 | 不宜 | 生态封闭，互通价值低 |
| Quick Entry（Mac） | 排除 | 平台级能力，Obsidian 无对应入口 |

### 4.5 排除 — 云端协作与 AI

Sharing & Collaborating（邀请协作、权限、Comment、Team、Space、SSO）、全部 AI 能力（Agent、Create with AI、Grow Ideas、Work Breakdown、To-Do 生成、Pitch Video、Image to Map、ChatGPT Plugin、MCP、Skill & CLI、抠图、Map Refine、Data Masking、Make Image、Thinking、Brainstorming Hub、Integration、Reorganize、Quick Explain、Draw to Map、Record to Map）、Web Clipper、Share to Gallery。

排除理由：均需 Xmind 账号、云服务或平台级集成，与「本地 Obsidian 插件」的产品边界不相容。唯一值得借鉴的是 **Xmind Skill & CLI 暴露的本地 `.xmind` 读写接口**——它证明 `.xmind` 的本地互操作是官方认可的路径，可作为 NewMind 未来做 `.xmind` 导入的技术参考。

### 4.6 一句话结论

v1 已覆盖「树 + 折叠 + 缩放 + 四色 + 自有格式」这一最小闭环；与 XMind 26 的差距集中在三层：**表达力**（富文本/备注富文本/标记/编号/图片）、**结构力**（多结构/多画布/浮动主题/联系线/外框/概要）、**互通力**（导入导出全家桶）。其中 P0 五项与 P1 的联系线/标签/折叠增强属于「离线可做且收益最高」的部分；甘特、Pitch、协作与 AI 应当明确排除，避免把插件做成 XMind 的残缺复制品。

---

## 5. 结论来源标注

| 结论 | 来源类型 | 具体证据 |
| --- | --- | --- |
| 版本 26.5.1107、buildNumber 202609082009 | 安装包字符串 | 注册表 Uninstall 项；`Xmind.exe` VersionInfo；`app.asar` 内 `/package.json` |
| 「构建日期 2026-10-27」不可采信 | 推断 | 与包内 `buildNumber` 冲突，无第三方证据 |
| 结构有 30 个图标 / 官方只列 9 类 | 安装包字符串 + 官方文档 | `structures/normal/` 文件清单；`/structure-new` 正文 |
| 富文本可对局部文字设格式 | 官方文档 | `/text-new`：「select part of the text… apply formatting」 |
| 主题类型 5 种、`Ctrl+Delete` 只删单主题 | 官方文档 + 安装包 | `/topic-editing-new`；`editor.deleteSingleTopic` 命令与 `CmdOrCtrl+Delete` 加速键 |
| 快捷键总表 | 安装包字符串（主）+ 官方文档（校验） | `/renderer/*.js` 命令注册表（147 条命令 / 11 分类 / accelerator）；指南各页明文 |
| 外框快捷键冲突（`Ctrl+B` vs `Ctrl+Shift+B`） | 证据冲突，已标注 | `/boundary-new` 写 Windows `Ctrl+B`；注册表为 `Shift+CmdOrCtrl+B` |
| 导出 10 种格式 | 安装包 locale + 官方文档 | locale 键「PNG, JPEG, SVG, PDF, Markdown, Word, Excel, PowerPoint (Pitch), OPML, TextBundle :: 将所有画布导出为10种文件格式」；`/export-new` |
| 导入支持 EdrawMind/MindManager/FreeMind/MindNode/DOCX/Markdown/OPML/TextBundle | 官方文档 | `/import-new` 正文列举 |
| 免费版每图最多 3 个画布 | 安装包 locale（用户可见文案） | 「Free plan users can create up to 3 sheets per map…」等多条同义串 |
| To-Do 属 Pro 功能、甘特编辑需订阅 | 官方文档 + locale | `/to-do-vs-task`；locale「Upgrade your subscription plan to enable Gantt chart editing.」 |
| 同图可混用多种结构 | 官方文档 | `/intro-new`、`/structure-new` 正文 |
| 桌面版 Outliner 仅支持本地文件 | 官方文档 | `/outliner-new` 原文「Outliner Mode on the desktop is only supported for local files currently.」 |
| 不做自动保存 | 官方文档 | `/save-file-new` 原文「Currently Xmind does not support auto-saving」 |
| 近 500 贴纸 / 31 种主题形状 | 官方文档 | `/sticker-illustration-new`、`/style-new` |
| 147 条可自定义命令 | 安装包字符串 | 命令注册表 `label:(…)(...),category:(…)(...)` 统计结果 |
| NewMind v1 能力基线 | 仓库文档 | `README.md`、`docs/v1-implementation-spec.md` |
| 「某功能在 NewMind 可离线实现」的全部判断 | 推断 | 基于 v1 模块 seam（`layout-chart.ts` / `svg-renderer.ts` / `file-format.ts`）与 Obsidian 插件 API 能力，未经原型验证 |

### 未证实清单

1. 真实构建日期（口述 2026-10-27 与 buildNumber 2026-09-08 冲突）。
2. 模板库（New From Template / Library）是否需要联网。
3. 链接数量上限的具体数值（locale 只有 `Up to $1 links supported` 占位串）。
4. PDF / Excel 作为**导入**来源的实际可用性（locale 出现，官方 Import 页未列）。
5. 30 个结构图标与界面中可选结构条目是否一一对应（图标集合可能包含未启用项）。
6. XMind 26 是否存在「自定义结构」能力（未见证据，按无处理）。
