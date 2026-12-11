# 宿主能力索引（按模板分层）

按 Cindy `v0.1.173-beta` 的插件手册整理。这是**查找入口，不是契约原文**：动手前用 `scripts/cindy-manual.sh section <章节> <小标题>` 读该宿主版本的原文，用 `scripts/cindy-src.sh grep` 核对实现。宿主升级后先跑 `scripts/cindy-src.sh changed` 看手册和运行时改了什么。

层记号：**M** = main.js（`src/host`，唯一有全局 `cindy` 的地方）；**P** = 页面（webview、settingsHtml、panel、mainView、taskView），**没有 `cindy.*`**；**N** = Node worker（`src/node`）。章节列用 `cindy-manual.sh` 可识别的短名。

目录：[1 模板已接好的](#1-模板已经接好的能力) · [2 声明与工具](#2-声明工具与包) · [3 main.js 宿主接口](#3-mainjs-宿主接口) · [4 联网与凭证](#4-联网与凭证) · [5 文件与数据](#5-文件与数据) · [6 界面与交互](#6-界面与交互) · [7 事件与 Agent 协作](#7-事件与-agent-协作) · [8 跨章规则](#8-跨章节硬规则) · [9 minCindyVersion](#9-mincindyversion-线索)

## 1. 模板已经接好的能力

| 能力 | 模板位置 | 手册依据 |
|---|---|---|
| 工具派发、交卷、45s 心跳 `tool-progress`、保留码重映射 | `src/kit/tools.ts`（`defineTool`/`serveTools`） | runtime §4 |
| 页面 ↔ main.js：`/wake` + BroadcastChannel + reqId 重发/去重 | `src/kit/envelope.ts`、`relay.ts`、`webview-link.ts` | panels §5（"wake → 广播 → 按 reqId 重发 → 去重"） |
| 状态持久化到 `/kv`（防抖、整体覆盖、≤64KB） | `src/kit/store.ts` `kvStorage` | settings §4.8 |
| 宿主语言/主题：`/app-context`、`host-context-changed` | `src/host/` 转发到 Store；`src/webview/lib/host.ts` | host-context §4.1 |
| Node worker 请求、`node-notification` 回流 | `src/host/node-link.ts`、`src/node/` | node-worker §4.12 |
| 单文件后台、CJS worker、无 node_modules | `tsdown.config.ts`、`scripts/check-bundle.mjs` | node-worker §4.12.3；packaging §7.2 |
| 页面 `<script type="module">` 外挂同源脚本 | Vite 构建 | 源码核对：`GHOST_HTML_CSP` 为 `default-src 'self'`，`cindy-ghost` 协议 standard+secure，`.js` 按 `text/javascript` 返回 |

页面会被销毁重建、main.js 可能被回收：模板首帧一律从 main.js 拉 Snapshot，权威状态落 `/kv`。超过 64KB 的数据改用 `fs:true` 私有目录或 `library`（§5）。

## 2. 声明、工具与包

| 能力 | ghost.json | 要点 / 上限 | 章节 |
|---|---|---|---|
| 身份 | `schemaVersion:3` `id` `name` `description` `version` `minCindyVersion` | id `^[a-z0-9][a-z0-9-]{0,31}$`；description 1–300 | manifest §2 |
| 召回线索 | `whenToUse` | 1–300 字；只写场景，不写调用顺序或"必须" | manifest §2 |
| 启动模式 | `launch` | 缺省 on-demand；`resident` 会在详情页标"常驻运行"，只在钩子/自动收同步时用 | manifest §2 |
| 显式点名 | `command` | 与已装插件重名拒装；声明了就必须有 `tools` | manifest §2 |
| Agent 工具 | `tools[]` | ≤48 个；单个 parameters ≤16,384 字节；名字小写开头 1–64 | tools §3 |
| 确认 / 自动执行 | `tools[].approval: "each-call"\|"auto"` | `auto` 计入权限 | tools §3.2 |
| 启动即可见 | `tools[].exposure:"startup"` | 每插件 ≤3、每任务 ≤8；schema ≤4KiB | tools §3.3 |
| 两段式目录 | 只声明 `list_tools`/`call_tool` | 工具多时用；目录要带 RULES | tool-discovery §3.5 |
| 随包手册 | `manual.items[]` | 1–8 条；`MANUAL.md` ≤64KB | manual §3.6 |
| 捆绑 Skill | `skill.items[]` | ≤4；name/description 与 SKILL.md 逐字一致 | bundled-skills §4.16 |
| 本地化 | `locales:{en,…}` | 必须有 `en`；单文件 ≤64KB；未知 key 拒装 | manifest §2.1 |
| 详情页介绍 | `readme:{en,…}` | md ≤128KB；图 ≤512KB×8 | manifest §2 |
| 更新说明 | 顶层 `releaseNotes` | 单语言纯文本；不能写进 locales | manifest §2；packaging §7.3 |
| 图标 | `icon` | png/jpg/webp/gif，≤180KiB，256–512px；来源要用户同意；不声明即默认符号 | packaging §7.1 |
| 就绪检查 | `setup.requires[]` | 0–8 组；引用 kv 需 `settingsHtml` | manifest §2 |
| Agent 可改设置 | `agentSettings[]` | 冲突返回 `SETTING_REVISION_CHANGED` | manifest §2 |
| 布尔能力 | `notify` `badge` `confirm` `form` `fs` `library` `deviceSync` `sessionContext` `pick` `workspace` `liveScreen` `mail` | 只能写 `true`，不用就省略 | manifest §2 |

## 3. main.js 宿主接口

| 能力 | 声明 | 调用（M） | 上限 | 章节 |
|---|---|---|---|---|
| 文本 LLM | `cindy:{text:["oneshot"]}` | `cindy.send({type:'cindy-request',kind:'oneshot_text',…,callId})` | prompt ≤32768；60s；`oneshotModel` 会被老宿主整包拒装 | runtime §4.0.2 |
| 向量化 | `cindy:{embed:["text"]}` | `kind:'embed_text'` | 每批 ≤32 条、合计 ≤65536 字 | runtime §4.0.3 |
| Web 搜索 | `cindy:{search:["web"]}` | `kind:'search_web'`，必须带 `callId`+`callerTool` | 只能在 tool-call 内；limit 1–10 | runtime §4 |
| 媒体生成 | `cindy.image`/`video` 动作 | 工具只返回业务参数，Agent 调 Core `media` | 生成完成不会唤醒插件 | media §4.0.4 |
| Cindy AI 媒体直调 | `cindy.models` 含 `media_request` | `kind:'media_request'` | ≤32MiB；`OUTCOME_UNKNOWN` 不重提 | media §4.0.4 |
| 决策 / 重排 | `cindy.models` 含 `decisions`/`rerank` | `kind:'decisions'\|'rerank'` | ≤16 图 | decisions-rerank |
| 寄存媒体 | `cindy:{media:["deposit"]}` | `kind:'deposit_media'` | 单次 ≤50MB；配额 1GB | runtime §4.0.1 |
| 宿主上下文 | — | `cindy.request({kind:'app-context'})`；P 用 `fetch('/app-context')` | 不含宿主版本；`organization.id` 不能做授权 | host-context §4.1 |
| 资源用量 | — | 只有 M：`kind:'resource-usage'` | 页面经中继拿 | host-context §4.1 |
| 能力协商 | — | `cindy.host.capabilities()`（先判断函数存在） | 判断能力用它或 `typeof`，不靠版本号 | host-context §4.1 |
| 模型目录 / 选模器 | `agent:{modelPreferences}`（收藏） | `GET /agent-models`；P：`window.cindyUI.pickModel`；M：`cindy.pickModel` | 同时一个选模请求，90s | agent-models |
| 当前任务元信息 | `sessionContext:true` | tool-call 的 `args.session_context` | 不授予文件权限 | session-context §4.13 |
| 宿主工具 | `agent:{hostTools:[…]}` | M/N：`cindy.host.call(server,tool,args)` | 安装时整体批准；不开放 `ghost_*` | host-tools |
| Node worker | `node:{entry,protocol,…}` | `cindy.node.request({method,params,timeoutMs,callId?})` | timeout 1–120s（缺省 30s）；在途 ≤32；params ≤256KB；stdout 行 ≤1MB | node-worker §4.12 |
| Worker 拿凭证 | `node.secretBindings[]` + `settingsHtml` | N：`request.cindy.secrets.<key>` | ≤4；不缓存不落盘 | node-worker §4.12.1 |
| Worker 起子进程 | `node.childSpawn:true` | `__CINDY_NODE__.spawnEntry` | 同时 ≤4；禁止再起 Node | node-worker §4.12.4 |
| 大文件下载 | `node` + `hosts` | `cindy.downloads.start({id,url,sha256})` | ≤8GiB；sha256 必填 | node-worker §4.12.1 |

## 4. 联网与凭证

main.js 和页面**都不能**直连外网（只有 HTTPS 图片例外）。一律走 `cindy.fetch`（M 或 N），由宿主代发并注入凭证。

| 场景 | 声明 | 做法 | 上限 | 章节 |
|---|---|---|---|---|
| Agent 在途调用里的一次 HTTPS | 不需要 `network` | `cindy.fetch({url,…,callId: msg.callId})`，交卷前用完 | callId 不能存、不能交给页面 | agent-call-context §4.2 |
| 页面按钮、后台、订阅触发的联网 | `network.hosts[]` | `cindy.fetch({method,headers,body,timeoutMs,as})` | 仅 443；body ≤256KB；timeout ≤60s；响应 ≤50MB；并发 4；重定向 3 | network §4.7 |
| 流式 / WebSocket | hosts 写 `wss://` origin | `as:'stream'`、`cindy.network.open/send/read/close` | 帧 64KiB；不自动重连 | network §4.7.1 |
| 用户填写的 API Key | `network.secrets[]` + `settingsHtml` | **设置页直接** `PUT /secrets/<key>`；宿主按 `inject` 注入请求头 | 明文读不回；0–6 条 | network §4.7 |
| OAuth / gh-cli / 登录邮箱 | `secrets[].source` | 设置页 `/oauth/<key>/connect`；M `cindy.fetch({authAccount})` | 每凭证 ≤8 账号 | network §4.7.2–3 |
| 自建实例多连接 | `network.connections[]` + `settingsHtml` | 设置页 `/connections` | 0–2 条 | network §4.7 |

模板约定：凭证原文不进 Store、`/kv`、BroadcastChannel、日志、Toast。设置页是唯一直接碰 `/secrets` 的页面，详见 recipes §8。

## 5. 文件与数据

| 能力 | 声明 | 调用（M） | 上限 | 章节 |
|---|---|---|---|---|
| 插件参数 | — | `/kv`（模板 Store 已用） | JSON object ≤64KB，整体覆盖 | settings §4.8 |
| 当前任务工作目录 | 在途调用不需要 | `cindy.fs({op,root:'workdir',callId})` | read ≤16MiB；计划模式不能写 | files-and-library §4.10 |
| 私有数据目录 | `fs:true` | `cindy.fs({root:'data',…})` | 256MB / 2000 文件；卸载回收 | files-and-library §4.10 |
| 持久作品库（SQLite） | `library:true` | `cindy.library({op})` | >16MB 分块写；结果 ≤2000 行；卸载不删 | files-and-library §4.10.1 |
| 多台电脑同步 | `deviceSync:true` | `cindy.deviceSync({op})` | ≤64KiB/条 | files-and-library §4.10.2 |
| 对话文件交接 | 参数声明 `cindy_handoff_files` | `cindy.fetch({upload:{handoff:[ref]}})` | ≤4 个、单个 64MiB | files-and-library §4.10.3 |
| 选目录 / 文件 | `pick:true` | `cindy.pick({mode})` → `cindy.fs({root:'picked',directoryRef})` | 间隔 ≥3s；本机路径不给页面 | directory-picker §4.14 |

## 6. 界面与交互

| 能力 | 声明 | 调用 | 上限 / 注意 | 章节 |
|---|---|---|---|---|
| 一级主视图 | `mainView:{title,icon,html,open?,side?,multiple?}` | P；先 `/wake` | icon 只能选 9 个系统名；壁纸开启时 body 透明；缺省单实例 | main-view §4.20 |
| 自定义导航图标 | `mainView.navIcon` | Forge 清洗 SVG | 清洗后 ≤6144 字节；min ≥0.1.92 | main-view §4.20 |
| 面板 | `panel:{title,html,position}` | P | `tab` 型离开即卸载；不要自画标题栏 | panels §5 |
| 设置页 | `settingsHtml`、`settingsHeight` 160–800 | P | 插件沉睡时不渲染；自适应高度别用 `100vh` | settings §4.8 |
| 任务页签 | `taskView:{title,html}` | M：`cindy.taskView({sessionId})`；P 读 `?session=` | 每任务一个 | task-view §4.22 |
| 聊天卡片 | `card:{}` | M：`card-update` | 纯 HTML+CSS ≤32KB；终版在交卷前发 | chat-cards §4.5 |
| 交互视图（MCP Apps） | `mcpApps.ui.*` | P-iv：`@modelcontextprotocol/ext-apps` | **另一套 CSP 与构建**，不和模板页面混用；min ≥0.1.122-beta | interactive-pages §4.23 |
| 顶部轻提示 | `notify:true` | M：`cindy.send({type:'notify',text})` | ≤200 字；间隔 ≥5s，超发被拒 | notifications §4.9 |
| 未读角标 | `badge:true` + `panel` | M：`type:'badge'` | 间隔 ≥500ms | notifications §4.9.1 |
| 系统确认框 | `confirm:true` | M：`cindy.confirm({body,danger?})` | body ≤300；间隔 ≥3s；全局一个；90s 视为拒绝 | confirm-dialog §4.18 |
| 系统表单 | `form:true` | M：`cindy.form({title,fields})` | ≤12 字段；10 分钟按取消 | form-dialog §4.19 |
| 右侧栏预览 | `preview.hosts` | M：`cindy.preview({url})` | 仅 https；间隔 ≥5s | panel-preview §4.15 |
| 推荐任务 | `recommendations[]` | M：`cindy.recommendations(items)` | ≤24 条 | recommendations §4.21 |
| 移动端页面 | `mobile:{channels,panel}` | 只桥接声明的频道 | 单条 ≤48KiB；**Host 不重发** | mobile-pages §5.1 |
| 文件打开方式 | `fileOpener` + `node` | M 收 `open-file` | 约 15s 内回执 | file-opener §4.25 |

模板选择：界面内提示用 `toast`（页面内），只有"离开插件页也要让用户知道"时才用 `notify`；破坏性操作优先模板 `confirm`（页面内），Agent 工具里的对外/破坏性动作用 `cindy.confirm`（系统级，见 recipes §7）。

## 7. 事件与 Agent 协作

| 能力 | 声明 | 调用（M） | 上限 | 章节 |
|---|---|---|---|---|
| 订阅事件 | `subscribe.topics[]` | `onHostMessage` 收 `type:'event'` | 缓冲 100 条；建议 resident | event-subscriptions §4.6 |
| 消息钩子 | `subscribe.hooks` + `launch:"resident"` | 回 `event-verdict` | 入口 3s；连续 3 次失败熔断 | message-hooks §4.6.1 |
| 控制节点 | `subscribe.hooks: will-*` | 先 `kind:'control-points'` 探测 | 时限 1–30s，每轮共享 5s | control-points §4.6.2 |
| 旁听工具执行 | `topics:["tool-execution"]` | `did-tool-execution` | 只读 | tool-observation |
| 唤醒自动化 | `routineEvents.events[]` | `routine-request` publish | 60 次/分 | routine-events |
| 卡片点击后让 Agent 继续 | `agent:{}` | `cindy.agent.run` | 点击票 2 分钟一次性 | agent-tasks §4.11 |
| 后台回合 | `agent:{background:true}` | `agent.run({trigger:'background'})` | 同时 1 条，间隔 ≥10s | agent-tasks §4.11 |
| 建任务 / 隐藏任务 | `agent:{tasks, hiddenTasks?}` | `cindy.tasks.*` | 无回调，自己轮询 | agent-tasks §4.11.3 |
| 请用户建定时自动化 | `agent:{schedule}` + tools + badge + panel | `cindy.agent.requestSchedule` | 最小 30 分钟 | agent-tasks §4.11.2 |
| 提供模型 / 执行引擎 | `models`、`harnesses[]` | `PUT /models`、ACP 子进程 | 见章节 | models §4.6.3；harnesses §4.6.4 |
| 预演事件 | — | `ghost_forge_simulate` | 需要 Forge 安装回执的 instanceId | forge-simulation §4.6.5 |

钩子、控制节点的判断**只能在 main.js 里同步完成**，不要转给页面或 worker（往返计入时限）。

## 8. 跨章节硬规则

1. 每个 tool-call 都交卷：330s 窗口，`tool-progress` 续期，绝对上限 30 分钟；更久就拆"提交 + 查询"。（模板 `serveTools` 已处理心跳与兜底交卷）
2. 不写宿主保留错误码（`GHOST_*`、`TIMEOUT`、`INTERNAL`）；`message` 写用户怎么恢复。
3. tool-call 触发的 `cindy-request`/`fetch`/`fs` 原样带 `callId`；不存、不给页面、不用于后台。
4. 在途调用免声明；页面按钮、订阅、后台发起的联网/文件都必须声明 `network`/`fs`。
5. Node 的 stdout 只写协议；日志写 stderr。
6. `node.entry` 只认 CommonJS `.js`/`.cjs`；禁止安装或首次运行时 `npm install`/下载代码。
7. 插件 HTML 不放行内联脚本和内联事件；外链只能用同页 `<a href="https://…">`，不能 `target="_blank"`/`window.open`。
8. 宿主保留路径（`/kv` `/secrets` `/oauth` `/wake` `/connections` `/app-context` `/agent-models` `/media-models` `/model-picker` `/model-preferences` `/models` `/harnesses` `/gallery` `/media/` `/library/` `/preview/` `/__boot__`）会遮蔽包内同名文件；页面里一律写绝对路径。
9. `/kv` 只放 JSON object、≤64KB、不放凭证。
10. 语言只跟随宿主（`uiLocale ?? locale`），不读 `navigator.language`。
11. 凭证明文不进沙箱；声明 user/oauth 凭证、connections、secretBindings 时必须有 `settingsHtml`。
12. 布尔能力不写 `false`；`badge` 需要 `panel`；`hiddenTasks`/`targets` 需要 `tasks`；消息钩子需要 resident；`fileOpener`/`liveScreen` 需要 `node`。
13. 频率：notify ≥5s；confirm/pick ≥3s；form ≥1s。用户取消后不循环重弹。
14. 结果不确定（`OUTCOME_UNKNOWN`、`DELIVERY_UNCERTAIN`、POST 超时）先查询，不盲目重发；`PERMISSION_DENIED` 不重试。
15. 媒体结果字段 `xdt_image_urls` 等必须照发。
16. Forge 源目录不能是已安装插件或宿主状态目录；安装、发布只在用户明确要求时做；发新版不顺手扩权限。

## 9. minCindyVersion 线索

有明确数值：`mainView.navIcon` ≥ 0.1.92；`mcpApps` 交互视图、`cindy_handoff_files`、`cindy.pick({mode:'file'})` ≥ 0.1.122-beta。

手册要求填"首个支持版本"但没给数值的：`taskView`、`manual`、`cindy.models`、`/model-preferences`、OAuth 设备码、`mcpApps.host` 系列等。做法：

```bash
scripts/cindy-src.sh grep '<字段或 API>'          # 确认当前宿主有实现
cd "$CINDY_SOURCE_DIR" && git log --oneline -S '<字段或 API>' -- apps/desktop/src/main | tail -1
git tag --contains <该提交> --sort=creatordate | head -1   # 首个包含它的版本
```

找不到确切版本时，填开发测试所用的宿主版本，并在运行时用 `typeof cindy.xxx === 'function'` / `cindy.host.capabilities()` 探测降级。旧宿主对未知能力的行为不一：`oneshotModel` 会整包拒装；`images`、`approval`、`exposure` 被静默忽略。
