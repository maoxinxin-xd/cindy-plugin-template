# 模板依赖的 Cindy 宿主接口

> 核对基准：本机 Cindy **0.1.173**。仓库里没有 `v0.1.173` 正式 tag，按 **`v0.1.173-beta`（bf2d2a6）** 核对，并对比了 `origin/main`（79d26b5，2026-12-11）：插件协议与 ghostPreload 两者之间没有影响模板的变化。
> 宿主升级后，用 `pnpm cindy:source show <path> --ref <新 tag>` 逐项复查本表。

| 模板用到的能力 | 模板位置 | Cindy 源码出处 |
|---|---|---|
| `ghost.json` v3 字段与校验（id、command、tools、locales、mainView、confirm、node、minCindyVersion） | `template/ghost.json`、`src/manifest.test.ts` | `packages/plugin-protocol/src/manifest.ts`；作者用 schema `packages/plugin-protocol/author/v3.8.0/ghost.schema.json` |
| id 规则 `^[a-z0-9][a-z0-9-]{0,31}$`、command ≤32 且不含空白和 `/` | `scripts/new.mjs` | `manifest.ts` 的 `GHOST_ID_RE` 与 command 校验 |
| `node: { entry, protocol: "json-rpc-stdio", lifecycle?, idleTimeoutSeconds? }`，entry 必须是 .js/.cjs 且不能与 main.js 相同 | `scripts/new.mjs --node`、`tsdown.config.ts` | `manifest.ts` 的 `GHOST_NODE_PROTOCOLS` / `GHOST_NODE_LIFECYCLES` 与 node 校验 |
| 页面同源端点 `/wake`、`/kv`、`/app-context` | `kit/webview-link.ts`、`kit/store.ts`、`webview/lib/i18n.ts`、`dev/vite-plugin.ts`（模拟） | `apps/desktop/src/main/cindy-brain/runtime/ghostPageHandler.ts` |
| 页面 ↔ main.js 用同源 `BroadcastChannel` | `kit/brain-bridge.ts`、`kit/webview-link.ts` | 手册 §4/§5；`cindy-brain/__tests__/forge.test.ts` 的同源能力用例 |
| `cindy.onHostMessage`：`tool-call`、`event`（`node-notification` / `node-status`）、`host-context-changed` | `kit/cindy.ts`、`kit/tools.ts`、`kit/node-link.ts` | `apps/desktop/src/shared/ghost.ts`；`cindy-brain/nodeRuntimeBroker.ts` |
| `cindy.send`：`tool-result`、`tool-progress`（心跳续期，基础窗口 330s）、`notify` | `kit/tools.ts` | `cindy-brain/executionPipe.ts`；`__tests__/pipeDispatcher.test.ts`（"长任务续命"） |
| `cindy.confirm`（需 `"confirm": true`） | `host/host.ts` 的 `clear_jobs` | `__tests__/confirmSlot.test.ts` |
| `cindy.node.request`（JSON-RPC stdio、stdout 只走协议） | `kit/node-link.ts`、`kit/node-stdio.ts` | `cindy-brain/nodeRuntimeBroker.ts`；手册 `plugin-node-worker.md` |
| 主题变量（`--panel-bg`、`--surface-elevated`、`--text-*`、`--accent-cta-bg`、`--motion-*` …） | `webview/styles/cindy.css`、`dev/host-tokens.css` | `apps/desktop/src/renderer/cindy-brain/ghostPanelTheme.ts`；`docs/design-rules/DESIGN.md` |
| Forge 打包 / 安装（源目录要独立，跳过 node_modules） | `scripts/build.mjs` 产出 `dist/package` | `cindy-brain/forge.ts` |

## 插件手册

手册就是 Cindy 内置的 `cindy-plugin-creator` Skill，源码位置：

```
apps/desktop/resources/system-skills/cindy-plugin-creator/SKILL.md
apps/desktop/resources/system-skills/cindy-plugin-creator/references/*.md
```

常用章节：`plugin-manifest.md`（§2）、`plugin-tools.md`（§3）、`plugin-runtime.md`（§4）、`plugin-panels.md`（§5）、`plugin-sandbox.md`（§6）、`plugin-packaging.md`（§7）、`plugin-node-worker.md`（§4.12）、`plugin-confirm-dialog.md`（§4.18）、`plugin-main-view.md`（§4.20）。

```bash
pnpm cindy:source show apps/desktop/resources/system-skills/cindy-plugin-creator/references/plugin-node-worker.md
```

## 核对方法

1. `pnpm cindy:source fetch` 更新远程引用。
2. `pnpm cindy:source` 看宿主版本对应的 tag 是否存在；没有就用最接近的 `-beta` 或提交号，并在结论里注明。
3. 用 `pnpm cindy:source show <path> --ref <tag>` 读源码，不要 checkout。
4. 新用到的宿主能力补进上表，并按需提高新插件的 `MIN_CINDY_VERSION`。
