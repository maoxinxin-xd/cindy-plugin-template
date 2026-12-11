# __PLUGIN_NAME__

__PLUGIN_DESCRIPTION__

只含随包手册的 Cindy 插件：没有工具、没有 Node、没有界面。Agent 用 `ghost_manual` 按需读取 `manual/` 里的 Markdown。

```bash
pnpm check    # 体检：手册规则（只有 .md、≤64KB、引用不悬空）、版本、entry
pnpm build    # 产出 dist/package/，再让 Agent 用 ghost_forge_install 安装
pnpm bump     # 同步升 package.json 与 ghost.json 的版本
```

手册放不进脚本和模板文件（宿主只允许 .md）。需要脚本时放进代码仓库，在手册里告诉 Agent 怎么取得和运行。
