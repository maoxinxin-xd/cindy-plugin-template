# 从三个插件提炼的经验

模板的取舍来自 vibefft-cindy、ai-account-manager、sky-canvas 三个插件的实践，以及 Cindy 自身的设计系统。这里记录"为什么这样定"，方便以后判断要不要改。

## 架构

| 经验 | 来源 | 模板里的落点 |
|---|---|---|
| 契约放在独立目录，界面与后台只通过契约交流；用 Biome `noRestrictedImports` 机械地禁止界面引用后台实现和 `node:*` | vibefft-cindy（`src/contract`、biome 覆盖规则） | `src/contract`、`biome.json` 两段防火墙 |
| 后台路由与界面共享类型，改一处两端编译期报错 | vibefft-cindy（oRPC router + contract） | oRPC `implement(uiContract)` + `ContractRouterClient<UiContract>` |
| 浏览器联调不能只模拟界面，要连同后台一起跑；否则"能在浏览器跑、装进去就坏" | vibefft-cindy（WebSocket dev bridge）、ai-account-manager（dev-bridge + `vite.brain.ts`） | 模拟宿主改为同源隐藏 iframe 加载**同一份** `src/host`，通道与生产完全一致，不再需要 WebSocket 中转 |
| 后台打成单文件，安装包不带 node_modules | vibefft-cindy（`scripts/build.ts`）、ai-account-manager（`vite.brain.ts`） | tsdown `deps.alwaysBundle` + `check-bundle.mjs` 体检 |
| 凭证只在后台，界面只看到"已配置 / 未配置" | ai-account-manager（账号与动态验证码只在本机生成） | AGENTS.md 红线 4 |
| 界面会被宿主销毁重建，状态不能只放在界面里 | sky-canvas、ai-account-manager | Host Store 权威状态 + Snapshot/Delta 投影 |
| 用 MessageChannel 在进程内回环测试整条链路，不依赖 Cindy | vibefft-cindy（`router.test.ts`） | `src/integration.test.ts` |

## UI

| 经验 | 来源 | 模板里的落点 |
|---|---|---|
| 颜色全部取宿主变量，本地只放回退值；浏览器联调用一份 dev token 模拟 Light / Dark | vibefft-cindy（`dev-tokens.css`）、Cindy `ghostPanelTheme.ts` | `cindy.css` 语义 token（清空 Tailwind 默认色板）、`dev/host-tokens.css`、`?theme=` |
| 灰阶 + 唯一的反相 CTA，状态色只表达状态 | Cindy `DESIGN.md` | `bg-cta`、`text-danger` / `text-success` |
| 胶囊控件、12/8/4 圆角、页内无投影 | Cindy `DESIGN.md` | `rounded-pill/box/inner/key`、`shadow-float` 只给浮层 |
| 动效用 motion，轻快不弹跳、不放大 | sky-canvas（motion）、Cindy Motion token | `lib/motion.ts`、`check-design` 禁 scale |
| 图标用 lucide，随包 | 三个插件一致 | `lucide-react` + `IconButton label` |
| 提示不插进布局，统一浮层 | 本模板定下的原则（"不要突然出现改变 UI 结构的提示"） | `toast()`、`confirm()`，`check-design` 禁 `role="alert"` 横幅 |
| 界面不写解释性文字，靠图标 + 悬停提示 | 本模板定下的原则（"不能有多余的文字 UI"） | `Tip`、`Empty`（图标 + 一行字） |

## 刻意没采用的

- **WebSocket 开发桥**：要维护第二套传输和端口；同源 iframe 方案与生产路径一致，HMR 也更简单。
- **SWC React 插件**：Vite 8 下官方插件基于 Oxc，更快，且不再提示迁移警告。
- **界面直连 Node worker**：Node 只能由 main.js 经宿主访问；界面需要本机能力时走 `uiContract → host → nodeContract`。
- **骨架屏动画、插画空状态**：与"安静、结构不变"冲突。
