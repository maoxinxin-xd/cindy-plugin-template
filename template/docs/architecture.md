# 插件架构

> 由模板仓同步（`pnpm sync`），插件仓里不要改这份文件。

## 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 界面 | Vite 8 + React 19 + Tailwind v4 + shadcn/ui 写法（Radix + cva）+ Zustand | Vite 8 自带 Rolldown/Oxc；React 插件用官方 `@vitejs/plugin-react`（Oxc 转换，Vite 8 下比 SWC 插件更快，官方推荐） |
| 动效 / 图标 | motion（LazyMotion）/ lucide-react | 全部随包，零外链 |
| 契约 | oRPC + Zod 4 | 一份契约，界面、后台、Node worker 三端共享类型与运行时校验 |
| 后台 | TypeScript → tsdown 打成单文件 `main.js`（IIFE） | 安装包里没有 node_modules，依赖全部内联 |
| 本机能力（可选） | `node/worker.cjs`（JSON-RPC stdio，宿主管理生命周期） | `ghost.json` 声明 `node` 时才构建 |
| 测试 | Vitest，进程内 BroadcastChannel / MessageChannel 回环 | 不开窗口、不启动 Cindy，全链路几百毫秒 |
| 规范 | TypeScript 7 + Biome 2（含导入防火墙）+ `check-design` + `check-bundle` | `pnpm check` 一次跑完 |

## 运行时拓扑

```mermaid
flowchart LR
  subgraph Webview["界面 src/webview"]
    UI[React 组件] --> P[投影 projection<br/>Snapshot + Delta]
    UI --> C[oRPC 客户端<br/>createRelayClient]
  end
  subgraph Brain["后台 main.js src/host"]
    B[brain-bridge<br/>去重 / 限流 / 广播] --> R[oRPC 路由]
    R --> S[(Host Store<br/>权威状态)]
    T[Agent 工具 serveTools] --> S
  end
  subgraph Node["Node worker（可选）src/node"]
    W[nodeContract 路由]
  end
  C -- "BroadcastChannel :rpc:v1" --> B
  S -- "BroadcastChannel :events:v1<br/>hello / delta / context" --> P
  Agent((Agent)) -- "tool-call / tool-result" --> T
  R -- "cindy.node.request<br/>JSON-RPC stdio" --> W
```

### 为什么这样分

- **后台是唯一的状态源。** 界面面板会被宿主随时销毁重建，Agent 也会在界面关闭时调用工具；所以状态只活在 main.js 的 Host Store 里，界面只是投影。
- **Snapshot + Delta。** 界面先订阅事件、再拉快照、再回放缓冲；任何对不上（instance 变了 / base ≠ revision / 收到 hello）都重拉快照。面板重建、后台被回收重启、热重载，都在一次往返内无损恢复。
- **oRPC 跑在一问一答的通道上。** Cindy 的两段通道（页面 ↔ main.js 的 BroadcastChannel、main.js ↔ Node 的 `cindy.node.request`）都是单次往返。`kit/relay.ts` 每次调用开一个 MessageChannel，把 oRPC 的端口协议收敛成 `frame → frame`，因此只支持一元调用；实时数据走 Delta 事件，大文件走 Cindy library / 媒体通道。
- **界面请求可重发。** 后台可能在冷启动；界面先 `fetch('/wake')`，每 500ms 重发同一信封，后台按 id 去重并缓存回复。

## 双模传输：同一份代码，两个宿主

| | 在 Cindy 里 | `pnpm dev`（浏览器） |
|---|---|---|
| 界面 | `cindy-ghost://` 加载 ghost.json 声明的 `webview/*.html`（主视图、设置页、面板…） | Vite `http://127.0.0.1:5173/webview/<页面>.html` |
| 后台 | 宿主拉起 `main.js` | 页面自动挂一个隐藏 iframe（`src/dev/brain.html`），加载**同一份** `src/host`，全局 `cindy` 换成 `mock-cindy` |
| 通道 | 同源 BroadcastChannel | 同源 BroadcastChannel（同一套代码） |
| `/wake` `/kv` `/app-context` | 宿主提供 | Vite 中间件模拟（`.dev-data/kv.json`） |
| Node worker | 宿主经 stdio 拉起 `node/worker.cjs` | Vite `ssrLoadModule` 加载 `src/node/worker.ts`，改动即热替换 |
| Agent 工具 | Agent 调用 | 控制台 `await cindyDev.tool('run_job', { title: 'x' })` |
| 主题 / 语言 | 宿主注入 | `?theme=dark`、`?locale=en` |

多个标签页同时打开时，用 Web Locks 保证只有一个模拟后台在跑。

## 目录

```
src/
  contract/       三端共享：状态 Schema、界面契约、Node 契约、工具入参（纯 TS + Zod，无运行时依赖）
  host/           main.js：装配（host.ts）、业务状态机（jobs.ts）、可释放启动（main.ts）、入口（entry.ts）
  node/           Node worker 业务（worker.ts）与入口（entry.ts）——拥有本机全部权限
  webview/        界面：App、features/*、components/ui/*（统一组件）、lib/*（mount 页面入口、连接、i18n、动效）、styles/*
  kit/            [模板同步] 通道、中继、投影、状态仓、工具分发、Node 链路
  dev/            [模板同步] 浏览器联调用的模拟宿主（不进安装包）
  *.test.ts       全链路、清单一致性、构建产物冒烟
scripts/          [模板同步] build / check-bundle / check-design / bump
```

**改业务**：`contract/` → `host/` → `webview/features/`（node 能力再加 `node/`）。
**不要改** `kit/`、`dev/`、`scripts/`、`docs/`、`styles/cindy.css`、`lib/motion.ts`、`components/ui/*`——它们由外层模板仓统一维护，用 `pnpm sync` 更新。确需改，先改模板仓再同步。

## 新增一个能力的标准步骤

1. **契约**：在 `contract/ui.ts`（或 `node.ts`）加一个 procedure，输入输出用 Zod。
2. **后台**：在 `host/host.ts` 的 `implement(uiContract)` 里实现；状态只经 `store.update` 改。
3. **界面**：`rpc.xxx.yyy(input)` 发起，`useHost(selector)` 读状态；不要在界面里另存一份业务状态。
4. **Agent 工具**（如需要）：`contract/tools.ts` 写入参 → `host.ts` 里 `defineTool` → `pnpm test:update-manifest` 回写 ghost.json → 补 `locales/en.json` 的工具说明。
5. **测试**：在 `src/integration.test.ts` 加一条回环用例。
6. `pnpm check && pnpm build`。

## 交付

`pnpm build` 产出 `dist/package/`（独立的 Forge 源目录）：

```
dist/package/
  ghost.json  main.js  locales/  webview/*.html  webview/assets/*  [node/worker.cjs]  [assets/]
```

在 Cindy 对话里让 Agent：
- 装到当前 Cindy：`ghost_forge_install`，source 指向 `dist/package` 的绝对路径；
- 只打包：`ghost_forge_pack` 得到 `.cindy` 文件。
