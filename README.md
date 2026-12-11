# Cindy 插件模板

一条命令生成一个**独立的** Cindy 插件仓库，架构、UI 规范、测试、构建、红线都已就位，不用每次重新讲一遍。

```bash
cp .env.example .env        # 按本机修改（Cindy 源码路径、宿主版本、GitHub 账号）
pnpm check                  # 环境体检
pnpm new my-plugin --name 我的插件            # 生成 apps/my-plugin（独立 git 仓库，已装好依赖）
pnpm new my-tool --name 本机工具 --node       # 带随包 Node worker（本机能力）
```

然后：

```bash
cd apps/my-plugin
pnpm dev      # 浏览器联调：界面 + 模拟宿主 + 同一份后台源码
pnpm check    # tsc + biome（导入防火墙）+ 设计规范检查 + 全链路测试
pnpm build    # 产出 dist/package/，在 Cindy 里让 Agent 用 ghost_forge_install 安装
```

## 仓库结构

```
cindy插件模板/
├── template/            插件模板本体（占位符 __PLUGIN_ID__ 等由 pnpm new 替换）
│   ├── src/contract     三端共享契约（Zod + oRPC）
│   ├── src/host         后台 main.js（权威状态、Agent 工具）
│   ├── src/node         可选：随包 Node worker
│   ├── src/webview      界面（React 19 + Tailwind v4 + shadcn/ui 写法）
│   ├── src/kit          [托管] 通道 / 中继 / 投影 / 状态仓 / 工具分发
│   ├── src/dev          [托管] 浏览器联调的模拟宿主
│   ├── scripts/         [托管] build / check-bundle / check-design / bump
│   └── docs/            [托管] architecture.md、design.md（UI 规范）
├── apps/                生成的插件（每个都是独立仓库，本仓库不跟踪）
├── scripts/             new / sync / apps / check / cindy:source / verify
├── docs/                工作流、Cindy 源码对照、三个插件的经验
└── .env.example         Cindy 源码路径、宿主版本、插件源码路径清单、GitHub 账号
```

## 命令

| 命令 | 作用 |
|---|---|
| `pnpm new <id> [--name 中文名] [--name-en ...] [--desc ...] [--command ...] [--node] [--gh] [--no-install] [--no-git]` | 生成插件到 `apps/<id>` |
| `pnpm apps` | 列出插件、版本、模板版本 |
| `pnpm sync [id...] [--write]` | 把模板的托管部分（kit、dev、scripts、docs、UI 组件、配置、AGENTS.md 托管段、依赖版本）同步进已有插件；默认只预览 |
| `pnpm check` | 环境体检：Node / pnpm / git、`.env`、Cindy 源码与插件源码路径、各插件模板版本 |
| `pnpm cindy:source [status\|fetch\|paths\|show <path>] [--ref <tag>]` | 查看 / 更新 Cindy 源码；按宿主版本 tag 读取文件（只用 `git show`，不切分支） |
| `pnpm verify` | 改模板后自检：临时生成普通版与 Node 版插件，跑 install → check → build → 冒烟 |

## 文档

- [template/docs/architecture.md](template/docs/architecture.md)：架构、数据流、双模传输、目录约定
- [template/docs/design.md](template/docs/design.md)：**UI 设计规范**（Cindy 灰阶、少文字、结构不变、统一提示、动效）
- [template/AGENTS.md](template/AGENTS.md)：插件开发红线（资源释放、单文件打包、零外链、导入防火墙与凭证）
- [docs/workflow.md](docs/workflow.md)：从新建到发布的完整流程、模板升级流程
- [docs/cindy-host-reference.md](docs/cindy-host-reference.md)：模板依赖的宿主接口与源码位置、核对方法
- [docs/lessons.md](docs/lessons.md)：从 vibefft-cindy / ai-account-manager / sky-canvas 提炼的经验

## 维护模板

1. 改 `template/`。
2. `pnpm verify` 通过。
3. 升 `package.json` 的 `version`（插件的 `.cindy-template.json` 会记录它）。
4. 提交；各插件里 `pnpm sync <id> --write` 拿到更新。
