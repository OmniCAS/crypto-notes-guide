---
title: 关于本站
---

## 内容从哪里来

笔记全部出自 [github.com/anthropics/crypto-notes](https://github.com/anthropics/crypto-notes)。本站固定对应其中一个提交，页脚写着提交号和日期；页面里指向 GitHub 的链接都带这个提交号，所以上游以后改动了，链接看到的仍是本站描述的那一版。

上游以 MIT 或 CC0 授权。本站保存了上游全部 Markdown 文件和 README 里用到的图，用来在页面上并排显示原文；Lean 代码、论文 PDF 和程序不复制，直接链到 GitHub。

## 导读怎么写

每篇导读固定五栏：它问什么、它的回答、关键想法、Lean 做到了哪一步、怎么看这个结论。数字和结论都取自这篇笔记自己的文件，页首注明依据了哪些文件。

导读先由模型起草，标“草稿”；有人逐条对过原文后改标“已核对”。中文标题和一句话概括也是这样产生的。

## 怎么更新

上游有新提交时：

1. `scripts/sync.sh` 拉取上游（默认只取 Markdown，`--full` 取全部）；
2. `scripts/extract.py` 重新生成篇目、分组、文件列表和原文副本；
3. 对比新旧数据，列出新增和改动的笔记，只重写这些篇的导读；
4. `npm run build` 生成静态页面，检查后发布。

## 本站的源码

本站的脚本、数据、中文标题和导读都在 [github.com/OmniCAS/crypto-notes-guide](https://github.com/OmniCAS/crypto-notes-guide)。

## 勘误

上游不接受 issue 和 PR，所以发现的问题只记在本站：写进对应笔记的导读，在“怎么看这个结论”一栏说明。
