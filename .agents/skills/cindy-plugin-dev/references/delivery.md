# 验证与交付

## 1. 本地闸门

```bash
.agents/skills/cindy-plugin-dev/scripts/plugin-gate.sh apps/<id>
```

依次：宿主兼容（`host-compat.sh --full`：作者 schema 字段、minCindyVersion，再用该版本宿主自己的 `validateGhostManifest` 校验整份 ghost.json）→ `pnpm check` → `pnpm build`（含安装包体检）→ `pnpm smoke`（产物冒烟）→ 打印 `dist/package` 摘要与绝对路径。任何一步失败就停在那里修，不要跳过。

`pnpm check` 覆盖源码：tsc、Biome（导入防火墙）、`check-design`（UI 规范）、Vitest（全链路回环、清单一致性）。

`pnpm smoke` 覆盖构建产物（必须在 build 之后）：用假宿主加载 `dist/package/main.js`，确认启动不依赖 Node 全局、ghost.json 里的每个工具都已注册并交卷、页面 html 都在包里、能干净停止；声明了 `node` 时再跑 `worker.cjs` 的 stdio 冒烟。

## 2. 浏览器验收（每次改界面）

`pnpm dev` 后用浏览器自动化或手动看：

- `?theme=light`、`?theme=dark`、`?locale=en`、`?locale=zh-CN`
- 窗口 320px 宽：无横向滚动，结构不变
- 控制台 `await cindyDev.tool('<工具>', {...})`：工具交卷、界面同步出现变化
- 刷新页面：状态从 `/kv` 恢复；改 `src/host` 文件：后台热重启、界面自动重连
- 控制台无报错（favicon 已处理）

## 3. Forge 打包与安装

| 用户想要 | 做法 |
|---|---|
| 一个 `.cindy` 文件 | `ghost_forge_pack`，`dir` = `dist/package` 绝对路径。只打包、不安装；成功即代表通过了宿主的清单校验 |
| 装进**当前** Cindy | 用户明确要求后 `ghost_forge_install`，`dir` 同上。它会自己校验并打包 |
| 装进另一台 / 另一个 Cindy | 先 pack，再在那个 Cindy 里导入 |
| 发布到组织或公开市场 | 只在用户明确要求时，按手册 §7.2–7.4 / §8（`cindy-manual.sh read packaging` / `publishing`）。提审前 ghost.json 必须有 `releaseNotes` |

注意：
- Forge 的源目录必须是独立的作者目录（`dist/package` 满足），不要指向已安装插件目录或宿主数据目录。
- 每次 `pnpm build` 会清空并重建 `dist/package`（包括里面的 `.cindy`），要保留产物就先拷走。
- 图标：新插件的图标来源（lucide 名称 / 随包 SVG / AI 生成 / Cindy 默认）要先征得用户选择；AI 生成图标只有用户明确选择时才用 `icon_source`。

## 4. 装进 Cindy 后的验收

安装成功不等于能用。在真实入口里走一遍，并如实汇报哪些验过、哪些没验：

- 打开入口（mainView / panel / 指令），首帧结构完整，无报错；
- Light / Dark 各看一遍，中英文各看一遍（Cindy 设置里切换语言，界面应自动跟随——这走的是 `host-context-changed`）；
- 让 Agent 调一次每个工具，检查交卷内容与界面同步；需要确认的操作，确认框出现且拒绝时无副作用；
- 在插件管理里停用再启用：状态恢复，没有残留定时器/进程（Node 进程应被宿主回收）；
- 订阅事件 / 控制节点类插件：用 `ghost_forge_simulate`（手册 §4.6.5）按安装回执的 `instanceId` 预演。

## 5. 发版

```bash
pnpm bump patch|minor|major     # 同步 package.json 与 ghost.json
# ghost.json 写 releaseNotes（单语言纯文本）
plugin-gate.sh .                 # 再过一遍闸门
```

用了新的宿主能力 → 同步提高 `minCindyVersion`（`host-compat.sh` 会检查它不高于当前宿主）。

## 6. 模板升级与 Cindy 升级

- 模板有更新：在模板仓 `pnpm sync`（预览）→ `pnpm sync <id> --write`，回插件仓 `pnpm install && pnpm check`，`git diff` 审阅。
- Cindy 升级：`cindy-setup.sh --fetch --detect-host` → `cindy-src.sh changed`（看插件相关源码改了什么）→ `host-compat.sh --full` → `plugin-gate.sh`。
