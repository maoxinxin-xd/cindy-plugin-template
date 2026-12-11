# __PLUGIN_NAME__（__PLUGIN_ID__）

__PLUGIN_DESCRIPTION__

## 本插件约定

<!-- 这一节归插件自己：写业务背景、外部服务、特殊决定。pnpm sync 不会改动这里。 -->

- 用途：__PLUGIN_DESCRIPTION__
- 入口：Cindy 一级主视图（mainView）
- 语言：zh-CN、en

<!-- cindy-template:begin（以下由模板仓 pnpm sync 维护，改动请提交到模板仓） -->

## 先读

- 架构：[docs/architecture.md](docs/architecture.md)
- UI 规范：[docs/design.md](docs/design.md)
- Cindy 插件手册：在 Cindy 里由 `cindy-plugin-creator` Skill 提供；源码核对路径见外层模板仓 `.env` 的 `CINDY_SOURCE_DIR` / `CINDY_PLUGIN_SOURCE_PATHS`。调用宿主新能力前，先按执行宿主的版本核对对应 tag 的源码。

## 命令

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 浏览器联调：界面 + 模拟宿主 + 同一份后台源码（含 Node worker 热替换） |
| `pnpm check` | tsc + biome（含导入防火墙）+ 设计规范检查 + 全部测试。**提交前必须通过** |
| `pnpm build` | 产出 `dist/package/` 并做安装包体检 |
| `pnpm test:update-manifest` | 按 Zod 入参回写 ghost.json 的 tools[].parameters |
| `pnpm bump [patch\|minor\|major]` | 同步升 package.json 与 ghost.json 版本 |

## 红线

### 1. 资源必须可释放

- main.js 的 `start()` 返回 `stop()`；业务模块各自提供 `dispose()`，在 `host.ts` 的 `dispose` 里串起来。
- 每个 `setInterval` / `setTimeout` / 订阅 / `AbortController` / 子进程 / 文件监听 / Socket 都要登记，`dispose()` 时统一释放。热重载、插件停用、宿主回收后不能留下孤儿。
- 长任务接收 `AbortSignal`；Agent 工具用 `context.signal`。
- Node worker 的临时文件、IPC 文件放在当前用户专属目录（`os.tmpdir()` 下按插件 id + 进程 id 建子目录，或 Cindy 提供的数据目录）。**禁止写死 `/tmp/xxx` 这类共享固定路径。**
- stdout 只写协议消息，日志一律 `process.stderr`。

### 2. 后台强制打包成单文件

- `main.js` 由 tsdown 打成 IIFE，所有依赖内联；`node/worker.cjs` 同理，只允许 `require` Node 内置模块。
- 安装包里没有 `node_modules`；`pnpm build` 的体检会拒绝 `require/import` 残留、外部包引用、source map、`.env`。
- main.js 跑在**浏览器沙箱**里：没有 `fs`、`child_process`、`process`。需要本机能力就声明 `node` 并放进 `src/node`，通过 `nodeContract` 调用。

### 3. 界面零外链，颜色只用语义 token

- 字体、图标、图片全部随包（`@fontsource-variable/inter`、`lucide-react`、`assets/`）；不引用 CDN、Google Fonts、远程图片。宿主 CSP 也会拦截。
- 颜色、圆角、阴影、字号只用 `styles/cindy.css` 定义的语义类（已清空 Tailwind 默认值）；它们桥接宿主 CSS 变量，深浅主题与换肤自动跟随。
- 不写 `#hex`、`rgb()`、`bg-[#...]`，不用 `hover:scale-*`，不用原生 `alert/confirm`，不读 `navigator.language`。`pnpm check` 会拦。
- 完整 UI 规范见 [docs/design.md](docs/design.md)：**界面不出现多余文字；结构从第一帧起不变；提示统一走 toast / confirm；动效轻快、不放大。**

### 4. 导入防火墙与凭证

- `src/webview/**`、`src/contract/**` 不能 import `src/host`、`src/node` 的实现，也不能用 `node:*`；界面和后台只通过 `src/contract` 的契约交流（类型用 `import type`）。Biome `noRestrictedImports` 强制执行。
- `src/host/**` 不能 import 界面、React、`src/node` 实现或 `node:*`。
- API Key、Token 等凭证**只存在后台**（main.js 的 kv、Cindy network 凭证代发，或 Node worker）；任何契约的输出、Delta、日志、Toast 都不能带出凭证原文。界面只看到"已配置 / 未配置"和脱敏尾号。
- 不在源码、ghost.json、测试快照里写真实凭证。

### 5. 工具与清单

- Agent 工具入参用 Zod 定义（`src/contract/tools.ts`），ghost.json 的 `parameters` 由 `pnpm test:update-manifest` 生成，手写会被测试拦下。
- 每个工具都必须交卷（`ok: true` 或业务 `errorCode` + 用户能照着做的 `message`）；不要使用宿主保留码 `INTERNAL`、`TIMEOUT`、`GHOST_*`。
- 危险操作（删除、覆盖、对外发送）先确认：Agent 发起的用 `cindy.confirm`，界面发起的用 `confirm()`。
- 改了 ghost.json 的能力声明，先查执行宿主版本对应的 Cindy 源码（`packages/plugin-protocol/src/manifest.ts`），并按需提高 `minCindyVersion`。

### 6. 修改边界

- 业务代码：`src/contract`、`src/host`、`src/node`、`src/webview/features`、`src/webview/lib/i18n.ts`、`locales/`、`ghost.json`。
- 模板托管（不要在插件里改，改模板仓后 `pnpm sync`）：`src/kit`、`src/dev`、`scripts/`、`docs/`、`src/webview/components/ui`、`src/webview/styles/cindy.css`、`src/webview/lib/{motion,cn,host}.ts`、本文件的托管段。

<!-- cindy-template:end -->
