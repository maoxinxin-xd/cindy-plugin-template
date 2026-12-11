# __PLUGIN_NAME__（__PLUGIN_ID__）

__PLUGIN_DESCRIPTION__

## 本插件约定

<!-- 这一节归插件自己：写业务背景、读者、手册的取舍。pnpm sync 不会改动这里。 -->

- 用途：__PLUGIN_DESCRIPTION__
- 入口：Agent 经 `ghost_manual` 读取；没有工具，所以只能靠 `ghost.json` 的 `whenToUse` 被召回
- 语言：zh-CN、en

<!-- cindy-template:begin（以下由模板仓 pnpm sync 维护，改动请提交到模板仓） -->

## 命令

| 命令 | 作用 |
|---|---|
| `pnpm check` | 体检手册与清单。**提交前必须通过** |
| `pnpm build` | 先体检，再产出 `dist/package/` |
| `pnpm bump [patch\|minor\|major]` | 同步升 package.json 与 ghost.json 版本 |

## 手册的硬规则（宿主强制）

- `manual.items` 最多 8 个单元；每个单元目录必须有 `MANUAL.md`。
- 目录里**只能有 `.md` 文件**，单文件 ≤64KB，合法 UTF-8，不写 frontmatter。脚本、图片、模板文件都放不进来。
- `name`：小写字母/数字加单连字符，≤64 字符；`description` 1–300 字符，写清"什么时候读它"。
- 只含手册的插件不能声明 `command`、`tools` 的空壳；但必须有 `entry`（占位 `main.js`）。
- `main.js` 顶层不要写 `const cindy`：会与宿主注入的全局冲突，脚本加载失败，对插件的所有调用都会超时且没有报错。
- 手册里引用其它文件，要写完整调用：`ghost_manual({ ghost_id: "...", path: "单元/子目录/文件.md" })`，`pnpm check` 会检查路径真实存在。

## 修改边界

- 业务内容：`manual/`、`ghost.json`、`locales/`、`AGENTS.md` 的上半部分。
- 托管文件（`scripts/**`、`.gitignore`、`CLAUDE.md`、本段）由模板仓 `pnpm sync` 维护，不要在这里改。
<!-- cindy-template:end -->
