# 排错

按现象查。先确认是 dev（浏览器）还是 Cindy 里出的问题：两边通道代码相同，差异只在宿主（`/wake`、`/kv`、`cindy.*`）。

## 安装与构建

| 现象 | 原因 / 处理 |
|---|---|
| `ERR_PNPM_IGNORED_BUILDS` | pnpm 11 默认拦截依赖的安装脚本。确认该依赖确实需要后，在插件的 `pnpm-workspace.yaml` 里 `allowBuilds: { "<pkg>": true }` |
| 插件里 pnpm 装到了外层仓 | 插件根缺 `pnpm-workspace.yaml`（它让插件成为独立 pnpm 根）。从模板补回 |
| 产物叫 `main.iife.js` / 找不到 `main.js` | tsdown IIFE 默认带格式后缀；模板用 `outputOptions.entryFileNames: "[name].js"` 固定，别删 |
| 体检：`main.js 含 require()/import` | 有依赖没被内联或用了动态 import。tsdown `deps.alwaysBundle: [/.*/]` 不要改；main.js 里不要 `import()` |
| 体检：`worker 依赖外部包 X` | 同上；原生模块（.node）无法内联，换纯 JS 实现或改用宿主能力 |
| 体检：引用了外部资源 | 字体/图标/图片改为随包：`@fontsource-variable/*`、`lucide-react`、`assets/` |
| `manifest.test` 工具参数不一致 | 改了 `contract/tools.ts` 没回写：`pnpm test:update-manifest` |
| Biome `noRestrictedImports` | 界面/契约引用了 host、node 或 `node:*`；改为经契约通信、`import type`。需要同时引用 host 与 node 的测试放 `src/*.test.ts` 根层 |
| `check-design` 报错 | 按提示换语义类 / `toast` / `confirm` / motion token；确需例外在该行写 `// design-allow: <规则> <原因>` |
| Vite 提示 `configLoader: 'native'` 不支持 | 配置里 import 本地 TS 文件要写 `.ts` 扩展名（tsconfig 已开 `allowImportingTsExtensions`） |

| `pnpm smoke`：某工具"没有注册" | ghost.json 的 `tools` 和 `host.ts` 的工具列表不一致；跑 `pnpm test:update-manifest` |
| `pnpm smoke`：接受了未声明的参数 | 工具入参不是严格对象；用 `z.strictObject` / `.strict()` |
| `pnpm smoke`：启动抛错 `xxx is not defined` | 后台用了 Node 专有全局（`process`、`Buffer`、`require`）；main.js 是浏览器沙箱，本机能力放 Node worker |
| `host-compat --full`：宿主校验拒绝 | 原因就是宿主装插件时会报的错；按提示改 ghost.json，必要时 `cindy-manual.sh search '<字段>'` |

## 运行时（dev 与 Cindy 通用）

| 现象 | 原因 / 处理 |
|---|---|
| 界面一直转圈 / 离线 | 后台没起来：dev 看控制台 `[cindy-dev] … 后台已启动`；Cindy 里看插件是否启用、main.js 是否在启动时抛错（`start()` 里的 await 失败会让桥接不建立） |
| 命令偶发"后台繁忙" | 同时在途 >16。把长任务改为"发起 + 写 Store 进度"，不要吊着 RPC |
| 命令超时 15s | 同上；或在调用处传 `{ timeoutMs }`（只用于确实慢但有上限的操作） |
| 界面状态和后台不一致 | 界面自己拼了状态（用 RPC 返回值改本地 state）。改为只读 `useHost`；或 patch 不是顶层整体替换 |
| 刷新后数据丢失 | 字段不在 `persistedKeys`；或 Schema 改了导致旧 kv 解析失败被丢弃（`appState.partial().safeParse`）——加兼容/迁移 |
| `/kv` 写入失败 413 | 超过 64KB；大数据移出 Store |
| 工具调用被判超时 | 超过 330s 没有 `tool-progress`；长循环里调用 `ctx.progress()`（kit 也会每 45s 自动心跳，但 handler 必须最终交卷） |
| 工具返回 `PLUGIN_ERROR` | handler 抛异常；改为返回业务 `errorCode` + 用户能照着做的 `message` |
| 确认框不出现 / `CONFIRM_UNAVAILABLE` | ghost.json 缺 `"confirm": true`；两次间隔不足 3s；全局已有一个确认框在等待。90s 无应答按"不同意"返回。都不要循环重弹（`cindy-manual.sh read confirm-dialog`） |
| 工具报 `INVALID_ARGS`，但参数看起来没问题 | 宿主注入了额外字段：kit 已剥离 `attachments`、`session_context`；其他保留参数（如 `cindy_handoff_files`）要在 Zod 入参里显式声明 |
| `notify` / `pick` / `form` 返回失败 | 频率限制（notify ≥5s、pick ≥3s、form ≥1s）或未声明能力；超发直接被拒、不排队 |
| 联网报错 / 请求没发出 | main.js 和页面不能直连外网，改用 `cindy.fetch`；非 Agent 在途调用要声明 `network.hosts`；见 recipes §8 |
| 页面里 `/kv` 404 | 用了相对路径（子目录页面会解析成 `/webview/kv`），必须写绝对路径 `/kv`；页面最好不直接写 kv（recipes §6） |
| `system.info` 显示 sandbox | ghost.json 没声明 `node`；或 dev 下 `/__dev/node` 报错（看终端 `[cindy-dev] node worker:`） |
| Node worker 没反应 | stdout 被日志污染（`console.log` 在 worker 里会破坏协议——用 `console.error`/stderr）；或单行超过 1MB |
| 语言不跟随 | 读了 `navigator.language`；必须用 `/app-context`，并在 `context` 事件后 `reloadLocale()` |
| 深色模式颜色不对 | 写死了颜色或用了 Tailwind 默认色；全部改语义类（`bg-card`、`text-fg-2`…） |

## dev 专有

| 现象 | 处理 |
|---|---|
| 新加的设置页 / 面板打不开 | ghost.json 没声明对应 html（Vite 入口取自 ghost.json）；dev 访问 `/webview/<名>.html` |
| 多个标签页互相干扰 | 正常：Web Locks 只让一个后台运行，关闭持锁页后其他页接管 |
| 改了 `src/kit`/`src/contract` Node worker 没更新 | 中间件只在文件变化时重建 worker；保存一次相关文件或重启 `pnpm dev` |
| 想清空模拟数据 | 删除插件目录下 `.dev-data/` |
| 想模拟某宿主能力 | 在模板仓 `template/src/dev/mock-cindy.ts` 补实现 → `pnpm verify` → `pnpm sync` |

## Cindy 宿主相关

- 先确认宿主版本与源码引用：`cindy-setup.sh`；看该版本相关代码：`cindy-src.sh grep <关键字>`。
- 宿主报 `MANIFEST_INVALID` 等：`ghost_forge_pack` 的 message 带具体原因；对照 `cindy-src.sh grep "<原因里的中文片段>" packages/plugin-protocol/src/manifest.ts` 找到校验逻辑。
- 兼容与拒装：`cindy-manual.sh read compatibility`（§9）。
