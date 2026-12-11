# Cindy 插件 UI 设计规范

> 由模板仓同步（`pnpm sync`），插件仓里不要改这份文件；插件自己的补充写在 AGENTS.md 的"本插件约定"里。
> 来源：Cindy 设计系统（`docs/design-rules/DESIGN.md`、`ghostPanelTheme.ts`）+ vibefft-cindy / ai-account-manager / sky-canvas 三个插件的实践。
> 能机器检查的条目由 `scripts/check-design.mjs` 和 Tailwind token 锁定强制执行，标 🔒。

## 0. 一句话

**像 Cindy 自己长出来的一块：灰阶、安静、紧凑；结构从第一帧起就不变，变化只发生在内容里。**

## 1. 视觉：Cindy 灰阶

| 用途 | 类名 | 说明 |
|---|---|---|
| 页面底 | （不铺） | 底色由宿主注入，mainView 开壁纸时是透明的；不要给 body 铺底色 |
| 卡片 / 浮层 | `bg-card` | 只在需要分组时用，不要卡片套卡片 |
| 胶囊底 | `bg-chip` | 次要按钮、标签 |
| 细线 | `border-line` | 1px，分组优先用留白，其次细线 |
| 正文 / 次要 / 辅助 | `text-fg` / `text-fg-2` / `text-fg-3` | 三档就够，不要再造灰 |
| 唯一强调 | `bg-cta text-cta-fg` | 反相（浅色黑底白字、深色白底黑字）；**一屏最多一个** |
| 状态 | `text-danger` / `text-success` | 只表达状态，不做装饰；不铺大面积红底 |
| 悬停 / 按下 | `bg-hover` / `bg-pressed` | 由正文色派生，深浅主题自动成立 |

- 🔒 Tailwind 默认色板、阴影、圆角、字号已全部清空（`cindy.css`），写 `bg-red-500`、`shadow-lg` 不会生效。
- 🔒 组件里不能写 `#hex` / `rgb()` / `bg-[#..]`。
- 每个语义色都桥接宿主 CSS 变量并带 Cindy 默认值：换主题、深浅切换零代码跟随。

**形状**：控件一律胶囊（`rounded-pill`）；容器 12（`rounded-box`）；内层控件 / 多行输入 / 行高亮 8（`rounded-inner`）；键帽 4（`rounded-key`）。

**投影**：🔒 页面内元素一律无投影；只有浮层（Tip、Toast、对话框、菜单）用 `shadow-float`。

**字体**：Inter（随包）+ 系统 CJK 回退。字号白名单 `text-11/12/13/14/16/20`，正文 13，标题 14 粗体，页内不出现超过 20 的字。数字列用 `.tabular`。

**图标**：只用 lucide-react（随包），默认 16px、描边 1.5–2，颜色继承文字色。不混用其他图标集，不用 emoji 当图标。

## 2. 文字：少即是多

- **界面上不出现解释性文字。** 没有副标题、没有"这里可以……"的说明段、没有使用提示条。需要解释的地方用 图标 + `Tip`（悬停提示）。
- 按钮文案 ≤ 4 个字（英文 ≤ 2 个词），动词开头："运行"、"清除"，不要"点击这里运行任务"。
- 只有图标的按钮必须用 `IconButton`，它强制要求 `label`（同时用作无障碍名称和悬停提示）。
- 空状态 = 一个图标 + 一行字（+ 至多一个操作）。不写段落、不放插画。
- 错误先说发生了什么，再给一个恢复动作（"重试"），不说"出错了，请联系管理员"。
- 所有文案进 `lib/i18n.ts`，中英同时写；语言跟随宿主（`/app-context`），🔒 不读 `navigator.language`。

## 3. 结构：从第一帧起不变

插件界面的**骨架在首帧就确定**，之后只有内容变化：

1. **固定骨架**：标题栏、输入区、列表区的位置和尺寸不随状态变化。连接中、离线、为空、有数据，都在同一个列表区里切换内容，不插入、不移除区块。
2. **🔒 不插入提示条。** 不要在布局里出现"已保存"、"连接失败"之类的横幅（会把内容往下推）。所有提示走统一的 `toast()`（浮在顶部，不占布局）。
3. **确认走统一弹窗**：界面发起的危险操作用 `confirm()`（components/ui/confirm）；Agent / 后台发起的危险操作用宿主的 `cindy.confirm`（ghost.json 声明 `"confirm": true`）。🔒 不用原生 `alert` / `confirm`。
4. **预留位置**：会出现/消失的控件（如悬停才显示的取消按钮）占好固定尺寸的槽位，用透明度切换，不改变宽度。
5. **加载不跳动**：首次加载在列表区中央放一个 `Spinner`；已有旧数据时静默刷新，不清空、不闪白。
6. 数字用 `.tabular`，计数变化时不抖动。
7. 宽度自适应宿主（mainView 可能很窄），最窄按 320px 检查；不出现横向滚动。

## 4. 动效：轻、快、不弹跳

动画库：**motion**（`motion/react`），统一以 `LazyMotion + domMax + m.*` 按需加载，`MotionConfig reducedMotion="user"` 跟随系统"减少动态效果"。

| token | 时长 | 用途 |
|---|---|---|
| `instant` | 80ms | 悬停反馈、轻浮层退出 |
| `fast` | 150ms | 颜色 / 透明度、轻浮层进入 |
| `base` | 200ms | 展开收起、尺寸 / 位置变化 |
| `enter` / `exit` | 250ms / 150ms | 对话框进入 / 退出 |

缓动：进入用 `ease.out`，退出用 `ease.in`，位移插值用 `ease.move`。

- 🔒 **禁止放大**：不用 `hover:scale-*`、`whileHover={{ scale }}`、scale > 1 的弹出。反馈只用透明度、底色、≤ 6px 的位移。
- 不用弹簧回弹、视差、装饰性循环动画；唯一允许循环的是 `Spinner`。
- 列表项增删用 `layout="position"` + `rise()`；对话框用 `dialog` 变体（淡入 + 6px 上移）。
- 🔒 组件里不写数字时长，从 `lib/motion.ts` 或 CSS 变量 `--motion-*` 取。

## 5. 密度

- 行高 40–44px，控件高 32px（`h-8`），小控件 28px。
- 页面内边距 16px，组间距 8 / 12px；不要大留白的"落地页"布局。
- 列表行悬停用 `bg-hover` + `rounded-inner`，不加边框、不加投影。

## 6. 统一组件（components/ui）

| 需求 | 用 | 不要 |
|---|---|---|
| 按钮 | `Button`（primary / secondary / ghost / danger）| 自己写 `<button className=...>` |
| 图标按钮 | `IconButton label=...` | 没有 label 的图标按钮 |
| 悬停说明 | `Tip` | `title` 属性、常驻说明文字 |
| 输入 | `Input` / `Textarea` | 原生无样式输入框 |
| 提示 | `toast.info/success/error` | 插入布局的横幅、原生 alert |
| 确认 | `confirm({...})` | 原生 confirm、自制弹窗 |
| 对话框 | `Dialog` | 新开页面、全屏遮罩以外的弹层 |
| 进度 / 加载 / 空 | `Progress` / `Spinner` / `Empty` | 骨架屏动画、插画 |

新增组件先看 shadcn/ui 的写法（Radix + cva），落在 `components/ui/`，并遵守本规范。

## 7. 无障碍

- 所有可交互元素键盘可达，焦点环用 `:focus-visible`（已全局设置）。
- 图标按钮有 `aria-label`（`IconButton` 自动处理）；状态图标外包 `Tip` 并提供文本。
- Toast：普通提示 `role="status"`，错误 `role="alert"`；悬停/聚焦时暂停计时。
- 尊重 `prefers-reduced-motion`。

## 8. 验收清单

- [ ] `pnpm check` 通过（含设计检查）。
- [ ] 浏览器 `pnpm dev`：`?theme=light`、`?theme=dark`、`?locale=en` 各看一遍。
- [ ] 窗口拉到 320px 宽：不横向滚动，结构不变。
- [ ] 断开后台（刷新模拟宿主 / 停服务）：只出现 Toast，布局不动；恢复后自动重连。
- [ ] 装进 Cindy 后，在真实入口里用 Light / Dark 各验一遍。
