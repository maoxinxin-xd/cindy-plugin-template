# 架构内部机制

概览图、目录和技术栈见插件仓里的 `docs/architecture.md`（同步自 `template/docs/architecture.md`）。本文件讲**扩展时必须遵守的机制与不变量**——改错这些，测试未必立刻报错，但装进 Cindy 后会出现丢状态、串号、卡死。

目录
- 1. 三个运行体与信任边界
- 2. 界面 ↔ main.js：信封、去重、唤醒
- 3. oRPC 中继：为什么只支持一元调用
- 4. 状态模型：Host Store + Snapshot/Delta
- 5. Agent 工具管线
- 6. main.js ↔ Node worker
- 7. 生命周期与释放
- 8. 开发模式（双模）
- 9. 数据与体积上限
- 10. 扩展点一览

## 1. 三个运行体与信任边界

| 运行体 | 代码 | 运行环境 | 能做 | 不能做 |
|---|---|---|---|---|
| main.js（后台） | `src/host` → tsdown IIFE | 宿主托管的**浏览器沙箱**，全局 `cindy` | 持有权威状态、处理 Agent 工具、调宿主 API、调 Node | 没有 `fs` / `process` / `require` |
| 页面 | `src/webview`（以及 panel / settingsHtml / taskView 等页面） | `cindy-ghost://` 同源页，可能随时被销毁重建 | 展示投影、发命令 | 不能拿凭证；不能 import `src/host`、`src/node` |
| Node worker（可选） | `src/node` → tsdown CJS | 宿主经 stdio 拉起的本机 Node 进程，完整本机权限 | 文件、子进程、本机网络 | stdout 只能写协议；不能被页面直接调用 |

依赖方向（Biome 强制）：`webview → contract/kit(纯)`；`host → contract/kit`；`node → contract/kit`。三者只在 `src/contract` 汇合。测试文件放在 `src/*.test.ts` 根层才能同时引用 host 与 node。

## 2. 界面 ↔ main.js：信封、去重、唤醒

- 频道名：`<pluginId>:rpc:v<PROTOCOL_VERSION>` 与 `<pluginId>:events:v<PROTOCOL_VERSION>`（`kit/protocol.ts`）。**改了信封或事件的不兼容结构就把 `contract/meta.ts` 的 `PROTOCOL_VERSION` 加 1**，新旧页面与后台不会互相误读。
- 请求信封 `{kind:"rpc", id:uuid, frame}`；回复 `{kind:"rpc-reply", id, ok, frame|error}`。
- 界面每 500ms 重发同一信封，后台按 `id` 去重：在途不重复执行，已完成的从回复缓存（64 条 / 60s）直接回放。**因此后台 handler 不需要、也不应该自己做"防重复提交"。**
- 唤醒：界面发请求前 `fetch('/wake')`（5s 内不重复），连续 6 次没回复强制再唤醒一次。main.js 冷启动、被回收后都靠这个恢复。
- 并发上限 16（`maxInflight`），超出直接回 `后台繁忙`；不要把长任务挂在一次 RPC 上（见 §3）。

## 3. oRPC 中继：为什么只支持一元调用

Cindy 的两段通道都是"一问一答"。`kit/relay.ts` 每次调用新建一个 `MessageChannel`，截获 oRPC 的请求帧交给通道，再把回复帧写回端口：

- 只转发请求帧（`t` 缺省或 1）；取消由本地 `AbortSignal` 处理，不跨通道。
- **不支持** event iterator（流式）、`File`/`Blob` 二进制体。需要实时进度 → 写进状态，经 Delta 推送；需要大文件 → Cindy library / 媒体 / fs 通道，契约里只传 id 或路径。
- 客户端默认超时 15s（`createRelayClient(..., { timeoutMs })` 或单次 `rpc.x(input, { timeoutMs })`），服务端单帧 30s。
- 错误：后台抛 `new ORPCError("CODE", { message })`，界面 `catch (e)` 后用 `e.code` 分支、`toast.error(...)` 呈现。不要把内部堆栈、凭证、路径拼进 message。

## 4. 状态模型：Host Store + Snapshot/Delta

- `createHostStore(initial, { storage, persist })`：`update(patch | fn)` 产生 `{instance, base, revision, patch}`；**patch 是顶层字段整体替换**。所以状态设计成"少量顶层字段，每个字段是一个完整的值"（如 `jobs: Job[]`、`settings: {...}`），而不是深层可变对象。
- 界面投影（`kit/projection.ts`）：先订阅 → 拉快照 → 回放缓冲；`instance` 变化、`base ≠ revision`、收到 `hello` 都会重拉快照。**界面不另存业务状态**，组件只 `useHost(selector)`。
- 命令只返回"受理结果"（如 `{id}`），状态变化一律走 Delta。这样 Agent 触发的变化、其他窗口触发的变化，界面都能看到。
- 持久化：`persistedKeys` 列出的顶层字段防抖 300ms 写 `/kv`（整个对象 ≤ 64KB）。启动时 `appState.partial().safeParse` 读回，**不合法就丢弃**，所以改 Schema 时要么兼容旧数据，要么给出迁移函数。运行中的东西（任务、连接）在 `recover()` 里标成失败，不假装还在跑。
- 大对象（列表上千条、图片、日志）不要进 Store：放 library / 文件，Store 里只放 id、摘要和分页游标。

## 5. Agent 工具管线

`kit/tools.ts`：`defineTool({ name, input: zod, run(input, ctx) })` → `serveTools(cindy, messages, tools)`。

- 入参先过 Zod（`.strict()`），失败返回 `INVALID_ARGS`；宿主注入的 `attachments`、`session_context` 在校验前剥离，经 `ctx.attachments`、`ctx.sessionContext` 交给工具。
- `ctx.signal`：插件停用 / 工具被取消时触发；`ctx.progress({progress,total,message})` 发 `tool-progress`（同时也是续命心跳，kit 另外每 45s 自动发一次空心跳）。
- **每个工具必须交卷**：返回 `{ok:true,result}` 或 `{ok:false,errorCode,message}`；异常会被转成 `PLUGIN_ERROR`；保留码 `INTERNAL`/`TIMEOUT`/`GHOST_*` 会被改写。
- 工具与界面共用同一个 Store 和业务模块：工具里 `jobs.start(...)`，界面自动出现这条任务——不要为 Agent 另写一套逻辑。
- ghost.json `tools[].parameters` 必须等于 `z.toJSONSchema(input)`（去掉 `$schema`）：`pnpm test:update-manifest` 生成，`manifest.test.ts` 校验。

## 6. main.js ↔ Node worker

- 链路：`createNodeClient<ContractRouterClient<NodeContract>>(cindy)` → `cindy.node.request({method:"orpc", params:{frame}})` → 宿主 → worker stdin JSON-RPC → `createFrameServer(nodeRouter)` → 原路返回。
- 推送：worker 里 `notify(params)` → JSON-RPC notification `method:"event"` → main.js 收到 `{type:"event", name:"node-notification", method:"event", params}` → 用 `onNodeEvent(messages, fn)` 订阅，**写进 Store**，界面经 Delta 看到。
- `__CINDY_NODE__`（由 ghost.json 是否声明 `node` 决定）为 false 时 main.js 不创建 Node 客户端；host 里对 `deps.node` 判空并降级（见 `system.info`）。
- worker 单行 ≤ 1MB，stdout 只写协议、日志写 stderr；宿主可能空闲回收 worker（on-demand），所以 worker 不能持有唯一一份状态——状态回到 main.js 的 Store。

## 7. 生命周期与释放

```
entry.ts  ──start(cindy)──▶ main.ts: createHost → startBrainBridge → serveTools → 订阅 context
                              ◀── stop(): offContext → tools.dispose → bridge.dispose → host.dispose
host.dispose: jobs.dispose（清定时器）→ store.flush（落盘）→ store.dispose
```

新增模块照此接入：在 `createHost` 里创建，`dispose` 里按创建的**逆序**释放。热重载（dev）与插件停用（生产）走的是同一个 `stop()`，dev 能热重载干净，生产才不会泄漏。

## 8. 开发模式（双模）

`pnpm dev` 时页面自动挂隐藏 iframe `/dev/brain.html`，里面用 `mock-cindy` 当全局 `cindy`，加载**同一份** `src/host/main.ts`。Vite 中间件模拟 `/wake`、`/kv`（`.dev-data/kv.json`）、`/app-context`（`?locale=`）、`/__dev/node`（`ssrLoadModule` 加载 `src/node/worker.ts`）。Web Locks 保证多标签页只有一个后台。

模拟宿主**只覆盖模板用到的 API**。接入新的宿主能力（network、library、form……）时：
1. 先在 `kit/cindy.ts` 补类型（以手册与宿主源码为准）；
2. 在 `dev/mock-cindy.ts` 补一个形状一致的模拟实现（返回值结构与真实宿主一致，失败分支也要能模拟）；
3. 这两处是模板托管文件——在**模板仓 `template/`** 里改，`pnpm verify` 通过后再 `pnpm sync` 到插件；若只是某个插件独有的能力，在插件里新建 `src/host/cindy-extra.ts` 扩展类型，不改 kit。

## 9. 数据与体积上限

| 项 | 上限 | 位置 |
|---|---|---|
| 单个 oRPC 帧 | 200,000 字符 | `kit/protocol.ts` `MAX_FRAME_CHARS` |
| `/kv` 整个对象 | 64KB | 宿主（dev 模拟同值） |
| 界面并发命令 | 16 | `startBrainBridge({ maxInflight })` |
| 工具调用 | 330s 窗口，`tool-progress` 续期 | 宿主 |
| Node 请求参数 / stdout 单行 | 256KB / 1MB | 宿主 / `kit/node-stdio.ts` |

## 10. 扩展点一览

| 想做 | 改哪里 | 详细步骤 |
|---|---|---|
| 新界面命令 | `contract/ui.ts` → `host/host.ts` → `webview/features/*` | recipes.md §1 |
| 新状态字段 | `contract/state.ts`（+ `persistedKeys`）→ `host` | recipes.md §2 |
| 新 Agent 工具 | `contract/tools.ts` → `host/host.ts` → `pnpm test:update-manifest` → `locales/en.json` | recipes.md §3 |
| 长任务 + 进度 | 业务模块写 Store，工具 `ctx.progress` | recipes.md §4 |
| 本机能力 | `contract/node.ts` → `node/worker.ts` → host 调用 | recipes.md §5 |
| 新页面（panel / settingsHtml / taskView） | 新 HTML 入口 + 复用 `lib/host.ts` | recipes.md §6 |
| 宿主能力（network、library、confirm、notify…） | host 里调 `cindy.*`，界面只看结果 | recipes.md §7 + capabilities.md |
| 凭证 / 第三方 API | Cindy network 凭证代发或 host kv，界面只见状态 | recipes.md §8 |
