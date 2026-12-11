# 开发配方

每个配方都给出"改哪几个文件、按什么顺序、写成什么样"。示例业务沿用模板自带的 `jobs`，换成你的领域名即可。完成后都要在 `src/integration.test.ts` 加一条回环用例，再跑 `pnpm check`。

目录
- §0 从示例业务改成自己的业务
- §1 新增一个界面命令
- §2 新增 / 修改状态字段（含持久化迁移）
- §3 新增一个 Agent 工具
- §4 长任务与进度
- §5 本机能力（Node worker）与 worker 推送
- §6 新增页面：panel / settingsHtml / taskView
- §7 调用宿主能力的通用写法
- §8 凭证与第三方 API
- §9 界面组件与文案
- §10 测试写法

## §0 从示例业务改成自己的业务

示例 `jobs` 只是演示，正式开发前替换掉：

1. `contract/state.ts`：换成自己的 Schema、`initialState`、`persistedKeys`。
2. `contract/ui.ts`：保留 `state.snapshot`（投影必需）和需要的 `system.info`，其余换成自己的命令。
3. `contract/tools.ts` + `host/host.ts` 的 `tools`：换成自己的工具（不需要就返回空数组，同时删掉 ghost.json 的 `tools` 与 `command`——有 `command` 必须有 `tools`）。
4. `host/jobs.ts` → 自己的业务模块（保持 `createXxx(store, opts)` + `dispose()` 形状）。
5. `webview/features/jobs/*` → 自己的视图；`webview/App.tsx` 换挂载的视图（Toast、Confirm、连接由 `mountPage` 的外壳提供，App 里不用再包）。
6. `webview/lib/i18n.ts` 两张表、`locales/*.json`、ghost.json 的 `description`/`whenToUse`/`mainView`（`whenToUse` 的默认文案说的是"任务"，一定要改成自己的场景）。
7. 删除或改写 `src/host/jobs.test.ts`、`src/integration.test.ts` 里的示例用例。
8. 插件 `README.md` 里的 `run_job` 示例换成自己的工具。
9. 模板默认声明了 `"confirm": true`：工具里不需要系统确认框时，同时删掉 ghost.json 的 `confirm` 和 `src/host/main.ts` 里注入的 `confirm`（不声明的能力不要留）。
10. **不需要本机能力时保留 `src/node`、`contract/node.ts` 和 `system.info` 不动**：没声明 `node` 时它们不会进入安装包（`__CINDY_NODE__` 为 false），而 `src/node/stdio.test.ts` 是托管文件，删掉会让下次 `sync` 出问题。
11. `pnpm test:update-manifest && pnpm check`。

## §1 新增一个界面命令

```ts
// contract/ui.ts —— 入参出参都用 Zod；命令只返回受理结果
notes: {
  add: oc.input(z.object({ text: z.string().trim().min(1).max(500) })).output(z.object({ id: z.uuid() })),
},
```

```ts
// host/host.ts —— 在 api.router({...}) 里实现；状态只经 store.update
notes: {
  add: api.notes.add.handler(({ input }) => {
    const note = { id: crypto.randomUUID(), text: input.text, createdAt: Date.now() };
    store.update((s) => ({ notes: [note, ...s.notes].slice(0, 200) }));
    return { id: note.id };
  }),
},
```

```tsx
// webview/features/notes/NotesView.tsx —— 发命令；结果从投影读，不用返回值拼状态
const notes = useHost((s) => s.snapshot?.state.notes ?? []);
const add = async (text: string) => {
  try { await rpc.notes.add({ text }); }
  catch { toast.error(t("failed")); }
};
```

业务错误：后台 `throw new ORPCError("NOTE_TOO_LONG", { message: "…" })`，界面 `catch (e) { if (e instanceof ORPCError && e.code === "NOTE_TOO_LONG") … }`（`ORPCError` 从 `@orpc/client` 导入）。

## §2 新增 / 修改状态字段

```ts
// contract/state.ts
export const note = z.object({ id: z.uuid(), text: z.string().max(500), createdAt: z.number().int() });
export const appState = z.object({ jobs: z.array(job).max(50), settings, notes: z.array(note).max(200) });
export const initialState: AppState = { jobs: [], settings: { defaultSteps: 5 }, notes: [] };
export const persistedKeys = ["jobs", "settings", "notes"] as const satisfies readonly (keyof AppState)[];
```

- 顶层字段是 Delta 的最小单位：高频变化的数据（如进度）和低频大数据（如列表）分成两个顶层字段，避免每次进度都整体推送大列表。
- 估算体积：所有 `persistedKeys` 合计 ≤ 64KB。超出就改为 library / 文件存储，Store 里只留索引。
- **改已有字段的结构**（改名、改类型）：旧 `/kv` 数据会解析失败被丢弃。需要保留用户数据时，在 `host/host.ts` 读取 kv 后、`appState.partial().safeParse` 之前做迁移：

```ts
const raw = await deps.storage.read().catch(() => ({}));
const migrated = migrate(raw); // 例如 { ...raw, notes: raw.memos ?? raw.notes }
const saved = appState.partial().safeParse(migrated);
```

## §3 新增一个 Agent 工具

1. 入参（`contract/tools.ts`），描述写在 `.describe()`，会进 ghost.json：

```ts
export const addNoteInput = z.object({
  text: z.string().min(1).max(500).describe("要记录的内容"),
}).strict();
```

2. 实现（`host/host.ts` 的 `tools` 数组），复用界面同一套业务：

```ts
defineTool({
  name: "add_note",
  input: addNoteInput,
  async run(input) {
    const id = notes.add(input.text);            // 与界面命令共用业务模块
    return { ok: true, result: { id } };
  },
}),
```

3. `pnpm test:update-manifest` 生成 `tools[].parameters`，然后在 ghost.json 里把该工具的 `description` 写成"给 Agent 看的说明"（做什么、何时用、返回什么、失败时怎么办）。
4. `locales/en.json` → `tools.add_note.description` 与 `parameters["/properties/text"].description`。
5. 有破坏性或对外动作：先 `cindy.confirm`（见 §7），拒绝时返回 `USER_DECLINED` 且不做任何改动。
6. 工具很多（≳ 8 个）或需要长说明：看手册"工具发现"与"manual"（`cindy-manual.sh read tool-discovery` / `manual`）。

工具命名：`snake_case` 动词开头；错误码 `UPPER_SNAKE`，不用 `INTERNAL`/`TIMEOUT`/`GHOST_*`。

## §4 长任务与进度

原则：**任务在后台跑，进度写进 Store；界面看投影，Agent 看 `ctx.progress`。**

```ts
// 业务模块：登记每个定时器 / AbortController，dispose 统一清理
const controllers = new Map<string, AbortController>();
async function run(id: string) {
  const controller = new AbortController();
  controllers.set(id, controller);
  try {
    for (let i = 1; i <= total; i++) {
      controller.signal.throwIfAborted();
      await doStep(i, controller.signal);
      patchTask(id, { step: i });                 // → Delta → 界面进度条
    }
    patchTask(id, { status: "done" });
  } catch (error) {
    patchTask(id, { status: controller.signal.aborted ? "cancelled" : "failed" });
  } finally { controllers.delete(id); }
}
dispose() { for (const c of controllers.values()) c.abort(); controllers.clear(); }
```

工具里等任务结束：参照模板 `jobs.waitFor(id, ctx.signal, (job) => ctx.progress({ progress: job.step, total: job.steps }))`。

## §5 本机能力（Node worker）

前提：创建时用了 `--node`，或在 ghost.json 加 `"node": { "entry": "node/worker.cjs", "protocol": "json-rpc-stdio" }`（字段与限制见手册 §4.12：`cindy-manual.sh read node-worker`）。

```ts
// contract/node.ts
files: {
  list: oc.input(z.object({ dir: z.string() })).output(z.array(z.object({ name: z.string(), size: z.number() }))),
},
```

```ts
// node/worker.ts —— 可以用 node:* ；所有句柄登记到 disposers
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
files: {
  list: api.files.list.handler(async ({ input }) => {
    const names = await readdir(input.dir);
    return Promise.all(names.slice(0, 500).map(async (name) => ({ name, size: (await stat(join(input.dir, name))).size })));
  }),
},
```

```ts
// host/host.ts —— 经 deps.node 调用，未启用时降级
const list = await deps.node?.files.list({ dir });
```

worker 主动推送：`createWorker(notify)` 里调用 `notify({ kind: "progress", ... })`；main.js 里 `onNodeEvent(messages, (params) => store.update(...))`（需要把 `messages` 传进 `createHost` 的 deps）。界面永远只看 Store。

本机安全：只访问用户选择或插件自己的目录（目录选择见手册 §4.14 pick）；临时文件放 `os.tmpdir()` 下按插件 id + pid 建的子目录，禁止写死 `/tmp/xxx`；子进程登记到 `disposers` 并在 dispose 时结束。

## §6 新增页面：设置页 / 面板 / 任务页签

约定：**所有页面都放在 `src/webview/`**，共用组件、样式、i18n、`lib/host.ts` 和 Biome 防火墙；Vite 的构建入口自动取自 ghost.json 的 `mainView.html`、`panel.html`、`taskView.html`、`settingsHtml`，不用改 `vite.config.ts`。

1. `src/webview/settings.html`：复制 `index.html`，把脚本改成 `./settings.tsx`（必须外挂同源脚本，宿主 CSP 不执行内联脚本）。
2. `src/webview/settings.tsx`：

   ```tsx
   import { SettingsPage } from "./features/settings/SettingsPage";
   import { mountPage } from "./lib/mount";

   await mountPage(<SettingsPage />, { fit: true });
   ```

   `mountPage` 统一做：开发时挂模拟宿主、按宿主语言加载文案、套上 `PageShell`（连接后台、Toast、Confirm、Tip、动效配置）。`fit: true` 让 html/body/#root 不再撑满 100%，给"宿主按内容定高"的设置页用；主视图、面板不加。
3. 页面组件直接写内容：用 `useHost((s) => s.snapshot?.state.settings)` 读，用 `rpc.settings.update(...)` 写，用 `toast` 提示。多个页面同时打开时看到的是同一份后台状态。
4. ghost.json 声明，`pnpm dev` 后访问 `/webview/settings.html` 联调：

   | 页面 | 声明 | 注意 |
   |---|---|---|
   | 设置页 | `"settingsHtml": "webview/settings.html"`，可选 `"settingsHeight": 160–800` | 插件沉睡时不渲染；不写 `settingsHeight` 时按内容自适应，所以入口用 `fit: true`，组件里不要用 `100vh`/`h-screen` |
   | 面板 | `"panel": { "title", "html": "webview/panel.html", "position" }` | `tab` 型离开插件页即卸载；不要自画标题栏 |
   | 任务页签 | `"taskView": { "title", "html": "webview/task.html" }` | 由 main.js 调 `cindy.taskView({ sessionId })` 打开；页面从 `?session=` 得知所属任务，状态按 sessionId 分区 |
   | 主视图 | `"mainView"` 已有；`open`/`side`/`multiple` 见手册 | 开启壁纸时 body 透明，不透明内容放进带主题 token 的容器；`multiple:true` 前先确认状态同步 |

**设置放哪里**：

- 用户在插件里改、需要自定义界面（预览、联动、凭证输入）→ `settingsHtml` 设置页（本节）。
- 还希望 Agent 能读改某项设置 → 再加 `agentSettings[]`，指向一对读/写工具（`cindy-manual.sh section manifest agentSettings`）。
- 只是几个简单字段、想用宿主原生表单 → `mcpApps.host.settings[]`（较新宿主才有，先 `cindy-src.sh grep 'settings' packages/plugin-protocol/src/hostUi.ts` 确认执行宿主支持，再填 `minCindyVersion`）。

页面里**不要直接写 `/kv`**（会和 main.js 的持久化互相覆盖），一律经 `rpc` 让 main.js 改。唯一例外是凭证，见 §8。手机端页面（`mobile`）走另一套桥（宿主不重发），需要时读 `cindy-manual.sh read mobile-pages` 再单独设计。

## §7 在 main.js 里调宿主能力

宿主能力只在 main.js 有（全局 `cindy`）。模板的做法是**依赖注入**：`main.ts` 从 `cindy` 取能力 → 传进 `createHost(deps)` → 业务只认 `deps`。这样单测和浏览器联调都能替换实现。

1. 在 [capabilities.md](capabilities.md) 找到能力，按章节读原文，`cindy-src.sh grep` 核对 API 形状。
2. ghost.json 加声明（布尔能力只写 `true`），必要时提高 `minCindyVersion`。
3. `kit/cindy.ts` 是托管文件；插件独有的类型放 `src/host/cindy-extra.ts`：

   ```ts
   // src/host/cindy-extra.ts —— 只写用到的字段，以手册与源码为准
   import type { CindyBrain } from "../kit/cindy";
   export interface CindyFsResult { ok: boolean; errorCode?: string; message?: string; [key: string]: unknown }
   export type CindyWithFs = CindyBrain & { fs?(input: Record<string, unknown>): Promise<CindyFsResult> };
   ```

4. `main.ts` 里注入，并**按函数是否存在探测**（不要靠版本号判断）：

   ```ts
   const extra = cindy as CindyWithFs;
   const host = await createHost({
     ...,
     notify: (text) => cindy.send({ type: "notify", text }),
     writeData: typeof extra.fs === "function" ? (path, text) => extra.fs!({ op: "write", root: "data", path, text }) : undefined,
   });
   ```

5. `HostDeps` 加可选字段；缺失时给出可恢复的业务错误（例如 `errorCode: "HOST_UNSUPPORTED"`，message 写"请升级 Cindy 后重试"）。
6. 浏览器联调需要时，在**模板仓** `template/src/dev/mock-cindy.ts` 补模拟实现 → `pnpm --dir <repo> verify` → `sync <id> --write`。

在 Agent 工具里调用时：

- 需要 `callId` 的调用（`cindy-request`、在途 `cindy.fetch`、`cindy.fs({root:'workdir'})`）用 `ctx.callId`，交卷前用完，不存进 Store。
- `sessionContext` 用 `ctx.sessionContext`：`workdir_is_local !== true` 时绝不当本机路径；`workdir_is_read_only` 时只读。
- 系统级确认（`cindy.confirm`）只在对外或破坏性动作前用：`ok:false` 表示没问到（窗口忙、间隔不足 3s），`confirmed:false` 表示用户拒绝，两者都不要循环重弹（参照模板 `clear_jobs`）。
- 频率受限的能力（notify ≥5s、confirm/pick ≥3s）在业务里节流，超发会被直接拒。

## §8 第三方服务与凭证

main.js 和页面都**不能直连外网**。外部 API 一律由宿主代发：`cindy.fetch`（main.js 或 Node worker）。

1. ghost.json：

   ```jsonc
   "settingsHtml": "webview/settings.html",
   "network": {
     "hosts": ["api.example.com"],
     "secrets": [{ "key": "apiKey", "source": "user", "inject": { "header": "Authorization", "format": "Bearer {value}", "hosts": ["api.example.com"] } }]
   }
   ```

   字段以手册为准：`cindy-manual.sh section network secrets`。OAuth、gh-cli、自建实例多连接见同章。
2. **设置页直接调宿主端点**（凭证不经过 main.js、BroadcastChannel、Store、`/kv`）：`PUT /secrets/apiKey`（写入）、`GET /secrets/apiKey`（只返回是否已配置和尾 4 位）、`POST /secrets/apiKey/check`、`DELETE`。这几行 fetch 放在 `src/webview/features/settings/` 里，输入框提交后立刻清空。
3. main.js 发请求时不带凭证，宿主按 `inject` 注入：把 `cindy.fetch` 包成 `deps.http`（同 §7），业务里只看状态码和业务字段。
4. 错误映射：401/403 → `errorCode: "AUTH_REQUIRED"`、message"请到插件设置页重新填写 API Key"；429 → `RATE_LIMITED`；网络超时的 POST 先查询再决定是否重发。
5. Node worker 确实需要明文时才用 `node.secretBindings`：只在 `request.cindy.secrets` 里读，不缓存、不落盘、不写日志。

Agent 在途调用里的一次性 HTTPS 请求可以不声明 `network`（带 `ctx.callId`），但页面按钮、后台任务触发的请求必须声明。

## §9 界面组件与文案

先读插件仓 `docs/design.md`。常用做法：

- **结构固定**：首帧就渲染完整骨架（工具栏、列表区、空状态位），数据到达只填内容，不让布局跳动。加载用骨架或 `phase` 状态，不用全屏 loading。
- **组件**：只用 `components/ui/*`（Button、Input、Dialog、Tip、Feedback…）。缺组件时先在模板仓加，再同步；插件里的组合件放 `features/<业务>/`。
- **提示**：成功、失败、撤销一律 `toast`；破坏性操作用页面内 `confirm`；不在页面里散落说明文字、横幅或 `alert()`。
- **颜色与动效**：只用 `cindy.css` 的语义 token（灰阶为主，状态色只用于状态）；动效用 `lib/motion.ts` 的预设，禁止放大（scale > 1）。`pnpm check` 里的 `check-design` 会拦截硬编码颜色和越界写法。
- **文案**：短、动词开头、不解释显而易见的事。所有可见文案走 `locales/*.json`，key 两种语言都要有；语言只跟随宿主。
- **主题**：在 `?theme=dark`、`?theme=light`、`?locale=en` 三种组合下都看一遍。

## §10 测试

| 改了什么 | 测试放哪 | 写法 |
|---|---|---|
| 业务模块（`src/host/*.ts`） | 同目录 `*.test.ts` | 直接 new 模块，注入内存 Store；参考 `jobs.test.ts` |
| 契约 + 后台路由 + 投影 | `src/integration.test.ts` | 用 `setup()` 起 host + 中继 + 投影，从 `rpc` 发命令、断言 `state()` |
| Agent 工具 | `src/integration.test.ts` | `emit({ type: "tool-call", ... })` 后 `await results(callId)`；覆盖成功、非法参数、用户拒绝、取消 |
| 宿主能力 | 同上 | 在 `setup()` 的 deps 里注入假实现（如 `confirmed: false`），不要在测试里依赖真实 `cindy` |
| Node worker | `src/integration.test.ts` 的 worker 段 | 直接调 `createWorker()` 的路由；进程级协议由托管的 `stdio.test.ts` 覆盖 |
| ghost.json 工具声明 | `src/manifest.test.ts` | 改了 Zod 入参后跑 `pnpm test:update-manifest` 回写 |

每个工具至少一条成功路径和一条失败路径。时间相关的逻辑注入 `stepMs` 之类的参数缩短，不用真实等待。交付前跑 `scripts/plugin-gate.sh`。
