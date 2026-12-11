# Cindy 插件模板仓

这是**生成插件的模板仓**，不是插件本身。

## 开发插件用 Skill

新建、开发、验证、交付插件时，先加载 `.agents/skills/cindy-plugin-dev/SKILL.md`（架构、宿主能力索引、配方、脚本都在里面）。下面是最小摘要。

## 用户说"新建一个插件"时

1. 和用户确认 id（1–32 位小写字母/数字/连字符）、中英文名、一句话描述、是否需要本机能力（`--node`）、是否要建 GitHub 仓库（`--gh`，对外操作，需用户明确同意）。
2. 在本仓库根目录运行 `pnpm new <id> --name <中文名> [...]`。
3. 之后的开发都在 `apps/<id>/` 里进行，遵守那里的 `AGENTS.md`。**不要**把插件代码写进 `template/`。

## 修改模板时

- 改了托管文件或架构约定，同步更新 `.agents/skills/cindy-plugin-dev/references/` 里对应的说明（尤其 architecture.md、recipes.md）。

- `template/` 里的文件会被复制进每个新插件；托管部分（见 `template/.cindy-template.json`）还会通过 `pnpm sync` 覆盖已有插件。改动要通用，不要写任何具体插件的业务。
- 改完运行 `pnpm verify`（临时生成两个变体，跑 install → check → build → 冒烟），通过后再升 `package.json` 的 `version`。
- 依赖版本在 `template/package.json` 里**精确锁定**；升级依赖后同时更新 `template/pnpm-lock.yaml`（在 verify 生成的临时插件里 `pnpm install` 后拷回）。
- 占位符：`__PLUGIN_ID__`、`__PLUGIN_NAME__`、`__PLUGIN_NAME_EN__`、`__PLUGIN_DESCRIPTION__`、`__PLUGIN_DESCRIPTION_EN__`、`__PLUGIN_COMMAND__`、`__MIN_CINDY_VERSION__`、`__TEMPLATE_VERSION__`、`__CREATED_AT__`。托管文件里不要出现占位符。

## Cindy 宿主接口

- 模板用到的每个宿主接口都要能在 Cindy 源码里找到出处。核对方法见 [docs/cindy-host-reference.md](docs/cindy-host-reference.md)。
- 读源码用 `pnpm cindy:source show <path>`（`git show`），**不要**在 `CINDY_SOURCE_DIR` 里切换分支或改文件——那是另一个正在开发的仓库。
- 宿主版本没有精确 tag 时（例如只有 `-beta`），结论要注明按哪个引用核对。

## 不要

- 不要提交 `.env`、`apps/` 下的插件、任何凭证。
- 不要在没有用户明确要求时执行 `--gh`、`git push`、`ghost_forge_install`、发布到市场。
