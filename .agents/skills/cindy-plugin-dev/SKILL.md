---
name: cindy-plugin-dev
description: 在「Cindy 插件模板」仓库里新建、开发、验证和交付 Cindy 插件：用 pnpm new 生成标准工程（React 19 + Tailwind v4 + oRPC/Zod 契约 + main.js 权威状态 + 可选 Node worker），按宿主版本查 Cindy 源码与官方插件手册，按配方扩展命令/状态/Agent 工具/本机能力/宿主能力，并过质量闸门后用 Forge 打包。用于本仓库或由它生成的 apps/* 插件；不用于修改 Cindy 宿主本身。
---

# Cindy 插件开发（模板架构）

本 Skill 位于模板仓 `.agents/skills/cindy-plugin-dev/`。下文的 `scripts/` 指本 Skill 的脚本目录，`<repo>` 指模板仓根目录（脚本会自动定位）。

如果当前环境还提供 Cindy 自带的 `cindy-plugin-creator` Skill，它的流程（按宿主版本核对源码、需求预检、图标征询、Forge 交付）照常适用；本 Skill 补充的是**本模板的架构、脚本和配方**，两者冲突时以宿主手册对宿主契约的描述为准。

## 先建立环境（每个会话一次，只读，几秒）

```bash
scripts/cindy-setup.sh          # 看模板仓、Cindy 源码、宿主版本、手册位置是否就绪
```

缺什么就补：没有源码 → `cindy-setup.sh --clone`（或 `--source <已有克隆>`）；源码旧 → `--fetch`；宿主版本未知 → `--detect-host`（macOS）或 `--host-version x.y.z`。这些命令只写模板仓的 `.env`，不会切换 Cindy 源码的分支。

## 架构一句话

main.js（浏览器沙箱，`src/host`）持有**唯一权威状态**；页面（`src/webview`）只是 Snapshot + Delta 投影，经同源 BroadcastChannel 上的 oRPC 单次往返发命令；Agent 工具与页面共用同一套业务和 Store；需要本机能力时 main.js 经 `cindy.node.request` 调随包 Node worker（`src/node`）。三端只在 `src/contract`（Zod + oRPC 契约）汇合，Biome 禁止跨层 import。后台由 tsdown 打成单文件，安装包无 node_modules、零外链。

改代码之前读 [references/architecture.md](references/architecture.md)（不变量、上限、生命周期）；概览图在插件仓 `docs/architecture.md`。

## 工作流

1. **新建**（用户要新插件时）：先确认 id（1–32 位 `a-z0-9-`）、中英文名、一句话描述、是否需要本机能力。`--gh` 会在 GitHub 建仓库并推送，只有用户明确要求才加。
   ```bash
   scripts/new-plugin.sh <id> --name <中文名> [--name-en ...] [--desc ...] [--node]
   ```
   之后所有改动都在 `apps/<id>/`，遵守那里的 `AGENTS.md`；不要把插件代码写进 `<repo>/template/`。
2. **设计预检**：把入口与空状态、Agent 工具 vs 界面操作、所需宿主能力与权限、语言、Light/Dark 验证方式、图标来源写进插件 `AGENTS.md` 的「本插件约定」。图标来源与是否用 AI 生成要问用户。
3. **查宿主能力**：想用的能力先在 [references/capabilities.md](references/capabilities.md) 找到声明字段、API、限制和手册章节，再用脚本读该宿主版本的原文：
   ```bash
   scripts/cindy-manual.sh toc <章节>            # 例：node-worker、network、§4.18
   scripts/cindy-manual.sh section <章节> <小标题>
   scripts/cindy-src.sh grep '<API 或字段名>'      # 宿主实现，默认只搜插件相关目录
   scripts/cindy-examples.sh field <ghost 字段>    # 官方插件里的真实声明（如已配置）
   ```
4. **实现**：按 [references/recipes.md](references/recipes.md) 的配方改 `contract → host → (node) → webview → 测试`。UI 遵守插件仓 `docs/design.md`（灰阶语义色、无多余文字、结构从首帧不变、提示只用 `toast`/`confirm`、motion 轻快不放大）。
5. **联调**：`pnpm dev`，浏览器 `?theme=dark` / `?locale=en`，控制台 `await cindyDev.tool('<工具>', {...})` 模拟 Agent。
6. **闸门**：`scripts/plugin-gate.sh apps/<id>`（宿主兼容含宿主自己的清单校验 → check → build → 产物冒烟 → 摘要）。
7. **交付**：按 [references/delivery.md](references/delivery.md)。`ghost_forge_pack` 只打包；`ghost_forge_install`、发布到组织/市场、`git push` 都只在用户明确要求时做。如实汇报验证过与没验证的部分。

出问题先查 [references/troubleshooting.md](references/troubleshooting.md)。

## 必须守住的边界

- **托管文件不在插件里改**：`src/kit`、`src/dev`、`scripts/`、`docs/`、`components/ui`、`styles/cindy.css`、`lib/{motion,cn,host}.ts`、配置文件。要改就改 `<repo>/template/`，跑 `pnpm --dir <repo> verify`，再 `pnpm --dir <repo> sync <id> --write`。插件独有的宿主类型扩展放 `src/host/` 下新文件。
- **状态只在 main.js 改**；命令只返回受理结果；界面不另存业务状态。
- **资源可释放**：定时器、订阅、AbortController、子进程都登记并在 `dispose()` 里逆序释放；不写死 `/tmp` 固定路径；Node 的 stdout 只走协议。
- **凭证只在后台**（Cindy network 凭证代发、main.js kv 或 Node worker）；契约输出、Delta、日志、Toast 不带凭证原文。
- **每个 Agent 工具都交卷**，用业务错误码，不用 `INTERNAL`/`TIMEOUT`/`GHOST_*`；破坏性或对外动作先确认。
- **宿主事实以源码为准**：宿主 API、字段、限制有疑问时用 `cindy-src.sh`/`cindy-manual.sh` 按宿主版本核对；宿主版本没有精确 tag 时说明按哪个引用核对。用了新能力就同步提高 `minCindyVersion`。
- **不要修改 Cindy 源码目录**（`CINDY_SOURCE_DIR` 可能是别人正在开发的工作区）：只读，不 checkout。

## 脚本

| 脚本 | 用途 |
|---|---|
| `cindy-setup.sh` | 配置/查看 Cindy 源码、宿主版本、手册位置（`--clone` `--source` `--fetch` `--detect-host` `--host-version` `--min-version`） |
| `cindy-src.sh` | 按宿主版本读源码：`ref` `show <path>[:a-b]` `grep <re> [path…]` `ls` `changed [旧引用]` `paths` |
| `cindy-manual.sh` | 读官方插件手册：`list` `toc` `read` `section` `search` `examples` |
| `cindy-examples.sh` | 查官方插件的真实写法：`list` `field` `grep` `show` |
| `new-plugin.sh` | 体检后调用 `pnpm new` |
| `host-compat.sh` | ghost.json 对宿主版本的兼容检查（字段、schema、minCindyVersion、node 枚举）；`--full` 再跑宿主自己的 `validateGhostManifest` |
| `plugin-gate.sh` | 交付前闸门并打印 Forge 源目录 |

所有脚本支持 `--help`；读源码类脚本支持 `--ref <tag|commit>` 覆盖宿主版本。
