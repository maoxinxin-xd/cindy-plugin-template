# Cindy 插件模板

[English](README.md) | 简体中文

一条命令生成一个**独立的** Cindy 插件仓库，架构、UI 规范、测试、构建、红线都已就位，不用每次重新讲一遍。

```bash
cp .env.example .env        # 按本机修改（Cindy 源码路径、宿主版本、GitHub 账号）
pnpm check                  # 环境体检
pnpm new my-plugin --name 我的插件            # 生成 apps/my-plugin（独立 git 仓库，已装好依赖）
pnpm new my-tool --name 本机工具 --node       # 带随包 Node worker（本机能力）
pnpm new my-guide --name 我的手册 --manual    # 只含随包手册：无界面、无工具、无 Node、无依赖
```

然后：

```bash
cd apps/my-plugin
pnpm dev      # 浏览器联调：界面 + 模拟宿主 + 同一份后台源码
pnpm check    # tsc + biome（导入防火墙）+ 设计规范检查 + 全链路测试
pnpm build    # 产出 dist/package/，在 Cindy 里让 Agent 用 ghost_forge_install 安装
```

## 让 AI 来开发（推荐）

仓库自带一个 Agent Skill：[`.agents/skills/cindy-plugin-dev`](.agents/skills/cindy-plugin-dev/SKILL.md)（Claude Code 经 `.claude/skills/` 软链接读取）。在本仓库里打开 Cindy、Claude Code 或 Codex，直接说"帮我做一个 xxx 插件"即可：Agent 会先配置 Cindy 源码与宿主版本，再按本模板架构新建、实现、过闸门、打包。

Skill 自带的脚本也可以手动用：

```bash
S=.agents/skills/cindy-plugin-dev/scripts
$S/cindy-setup.sh --clone            # 没有 Cindy 源码时克隆（或 --source <已有克隆>）
$S/cindy-setup.sh --detect-host      # 读取本机 Cindy 版本（macOS）
$S/cindy-manual.sh toc node-worker   # 按宿主版本读官方插件手册
$S/cindy-src.sh grep 'cindy.confirm' # 按宿主版本搜宿主源码
$S/plugin-gate.sh apps/my-plugin     # 交付前闸门：宿主兼容 → check → build → 冒烟
```

## 仓库结构

```
cindy-plugin-template/
├── template/            插件模板本体（占位符 __PLUGIN_ID__ 等由 pnpm new 替换）
│   ├── src/contract     三端共享契约（Zod + oRPC）
│   ├── src/host         后台 main.js（权威状态、Agent 工具）
│   ├── src/node         可选：随包 Node worker
│   ├── src/webview      界面（React 19 + Tailwind v4 + shadcn/ui 写法）
│   ├── src/kit          [托管] 通道 / 中继 / 投影 / 状态仓 / 工具分发
│   ├── src/dev          [托管] 浏览器联调的模拟宿主
│   ├── scripts/         [托管] build / check-bundle / check-design / bump
│   └── docs/            [托管] architecture.md、design.md（UI 规范）
├── template-manual/     只含手册的模板（零依赖，pnpm new --manual 使用）
├── apps/                生成的插件（每个都是独立仓库，本仓库不跟踪）
├── scripts/             new / sync / apps / check / cindy:source / verify
├── docs/                工作流、Cindy 源码对照、三个插件的经验
├── .agents/skills/      cindy-plugin-dev：架构说明、宿主能力索引、开发配方、交付与排障、shell 脚本
└── .env.example         Cindy 源码路径、宿主版本、插件源码路径清单、GitHub 账号
```

## 命令

| 命令 | 作用 |
|---|---|
| `pnpm new <id> [--name 中文名] [--name-en ...] [--desc ...] [--command ...] [--node \| --manual] [--gh] [--no-install] [--no-git]` | 生成插件到 `apps/<id>`；`--manual` 生成只含手册的插件 |
| `pnpm apps` | 列出插件、版本、模板版本 |
| `pnpm sync [id...] [--write]` | 把模板的托管部分（kit、dev、scripts、docs、UI 组件、配置、AGENTS.md 托管段、依赖版本）同步进已有插件；默认只预览 |
| `pnpm check` | 环境体检：Node / pnpm / git、`.env`、Cindy 源码与插件源码路径、各插件模板版本 |
| `pnpm cindy:source [status\|fetch\|paths\|show <path>] [--ref <tag>]` | 查看 / 更新 Cindy 源码；按宿主版本 tag 读取文件（只用 `git show`，不切分支） |
| `pnpm verify` | 改模板后自检：临时生成普通版、Node 版和手册版插件，跑 check → build → 冒烟；并确认手册体检会拒绝脚本、超大文件和悬空引用 |

## 文档

- [.agents/skills/cindy-plugin-dev/SKILL.md](.agents/skills/cindy-plugin-dev/SKILL.md)：AI 开发入口；`references/` 下有架构、宿主能力索引、开发配方、交付、排障

- [template/docs/architecture.md](template/docs/architecture.md)：架构、数据流、双模传输、目录约定
- [template/docs/design.md](template/docs/design.md)：**UI 设计规范**（Cindy 灰阶、少文字、结构不变、统一提示、动效）
- [template/AGENTS.md](template/AGENTS.md)：插件开发红线（资源释放、单文件打包、零外链、导入防火墙与凭证）
- [docs/workflow.md](docs/workflow.md)：从新建到发布的完整流程、模板升级流程
- [docs/cindy-host-reference.md](docs/cindy-host-reference.md)：模板依赖的宿主接口与源码位置、核对方法
- [docs/lessons.md](docs/lessons.md)：从 vibefft-cindy / ai-account-manager / sky-canvas 提炼的经验

## 只含手册的插件

插件可以只带一份随包手册（`manual/<单元>/MANUAL.md`），由 Agent 用 `ghost_manual` 按需读取。宿主强制：最多 8 个单元、只能放 `.md`（不能放脚本）、单文件 ≤64KB、单元描述 ≤300 字符；仍然必须有 `entry`（占位 `main.js`），没有工具时不能声明 `command`。`pnpm check` 与 `pnpm build` 会检查这些规则；带工具的普通插件也通过 `check-bundle` 获得同样的手册体检。

## 维护模板

1. 改 `template/`（或 `template-manual/`）。两边的 `scripts/lib/manual.mjs` 必须一致，`pnpm verify` 会检查。
2. `pnpm verify` 通过。
3. 升 `package.json` 的 `version`（插件的 `.cindy-template.json` 会记录它）。
4. 提交；各插件里 `pnpm sync <id> --write` 拿到更新。
