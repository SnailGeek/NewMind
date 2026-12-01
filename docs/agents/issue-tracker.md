# Issue tracker: local

这个仓库的议题（issue）与规格（spec）都是仓库里的 Markdown 文件，不使用 GitHub / GitLab 的线上议题。

## 目录约定

- 每个特性一个目录：`.scratch/<feature-slug>/`
- 规格说明：`.scratch/<feature-slug>/spec.md`
- 实施议题：`.scratch/<feature-slug>/issues/<NN>-<slug>.md`，从 `01` 开始编号，一票一文件，不要合并成一份大工单
- 分诊状态写在文件靠上的一行 `Status:` 里
- 评论与会话历史追加到文件末尾的 `## Comments` 之下

## 寻路（wayfinder）约定

- 地图：`.scratch/<effort>/map.md`，正文写 Notes、Decisions so far、战争迷雾
- 子工单：`.scratch/<effort>/issues/NN-<slug>.md`，一行 `Type:`（research / prototype / grilling / task），一行 `Status:`（claimed / resolved）
- 阻塞：文件靠上的一行 `Blocked by: NN, NN`；列出的文件都 resolved 才算解锁
- 认领：把 `Status: claimed` 写进去，再开始干活
- 解决：在 `## Answer` 下追加结论，置 `Status: resolved`，并在 `map.md` 的 Decisions so far 里补一条指针

## 给代理的提示

- 建票、改票都用 Markdown 文件本身，不需要 `gh` CLI
- 新票从 `.scratch/` 开始找目录；目录不存在就先建
- 编号只增不减，删票不要复用编号
