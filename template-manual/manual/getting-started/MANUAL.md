# 入门

这是手册的入口单元。Agent 通过 `ghost_manual({ ghost_id: "__PLUGIN_ID__" })` 看到所有单元，
再用 `ghost_manual({ ghost_id: "__PLUGIN_ID__", path: "getting-started" })` 读本文件。

## 怎么写

- 一个单元一个目录，目录里必须有 `MANUAL.md`；更深的资料放 `.md` 子文件，并在这里给出完整调用：
  `ghost_manual({ ghost_id: "__PLUGIN_ID__", path: "getting-started/references/example.md" })`
- 只能放 `.md` 文件，单文件不超过 64KB，不写 frontmatter。
- 每个单元的 `description`（在 `ghost.json` 的 `manual.items` 里）不超过 300 字符，写清"什么时候读它"。
- 手册里的脚本、模板文件放不进插件：放进代码仓库，由手册告诉 Agent 怎么取得和使用。
