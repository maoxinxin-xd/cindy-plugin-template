# 工作流

## 1. 新建

```bash
pnpm new photo-tidy --name 照片整理 --name-en "Photo Tidy" --desc "按日期整理本地照片" --node
```

- 生成 `apps/photo-tidy/`：占位符已替换、依赖已安装、git 已初始化并做了第一次提交。
- `--node` 会在 `ghost.json` 加上 `"node": { "entry": "node/worker.cjs", "protocol": "json-rpc-stdio" }`，构建时产出 worker。
- `--gh` 会用 `gh repo create $GITHUB_OWNER/<id> --private --source . --push` 建远程仓库（对外操作，按需使用）。
- 插件仓完全独立：可以移出 `apps/`，也可以单独克隆到其他电脑开发。

## 2. 设计先行（动手前 10 分钟）

按 Cindy 插件手册的预检，先在插件 `AGENTS.md` 的"本插件约定"里写下：

- **入口与空状态**：用户从哪里打开（mainView / panel / taskView / 指令），空的时候显示什么。
- **权限与验证**：哪些动作由 Agent 工具触发、哪些在界面里触发；需要 `confirm` / `network` / `node` / `fs` 中的哪些。
- **语言与主题**：至少 `zh-CN`、`en`；Light / Dark 都要验。
- **图标**：`mainView.icon` 用 lucide 名称，或者随包 SVG。

## 3. 开发循环

```
contract（契约）→ host（状态与路由）→ webview/features（界面）→ integration.test.ts（回环用例）
```

- `pnpm dev`，浏览器打开 `http://127.0.0.1:5173`。改界面热更新；改 `src/host` 模拟后台自动重启并保留 `/kv` 数据；改 `src/node` worker 热替换。
- `?theme=dark`、`?locale=en` 切主题和语言；控制台 `await cindyDev.tool('<工具名>', {...})` 模拟 Agent。
- 新增 Agent 工具：写 Zod 入参 → `defineTool` → `pnpm test:update-manifest` → 在 ghost.json 写工具说明（中文）→ `locales/en.json` 补英文。

## 4. 提交前

```bash
pnpm check
```

包含：TypeScript、Biome（含导入防火墙）、设计规范检查、全链路测试、ghost.json 与契约一致性。

## 5. 装进 Cindy 验证

```bash
pnpm build
```

在 Cindy 对话里：

> 用 ghost_forge_install 安装 `<绝对路径>/apps/photo-tidy/dist/package`

然后在真实入口里走一遍：打开主视图、Light / Dark、中英文、Agent 调工具、停用再启用（检查资源释放与状态恢复）。

## 6. 发版

```bash
pnpm bump minor          # package.json 与 ghost.json 同步升版
# 在 ghost.json 写 releaseNotes
pnpm check && pnpm build
```

打包成 `.cindy`：让 Agent 调 `ghost_forge_pack`。发布到公开市场或组织：按 Cindy 插件手册 §7.3 / §8 的流程（需要用户明确同意）。

## 7. 模板升级

在模板仓：

```bash
pnpm sync                 # 预览每个插件会改哪些文件
pnpm sync photo-tidy --write
```

在插件仓：

```bash
pnpm install && pnpm check
git diff                  # 审阅，不满意就 git checkout .
```

`sync` 只覆盖托管文件（`.cindy-template.json` 的 `managed`）、`AGENTS.md` 托管段和 `package.json` 的脚本与依赖版本；业务代码、`ghost.json`、`locales`、i18n、插件自己的依赖永远不碰。

## 8. 跟进 Cindy 更新

```bash
pnpm cindy:source fetch          # 更新远程引用（不切分支）
pnpm cindy:source                # 看最新 tag、宿主版本对应的 tag
pnpm cindy:source paths          # 插件相关源码路径是否还在
pnpm cindy:source show packages/plugin-protocol/src/manifest.ts --ref v0.1.173-beta
```

宿主升级后：更新 `.env` 的 `CINDY_HOST_VERSION`，核对 [cindy-host-reference.md](cindy-host-reference.md) 里列的接口有没有变化。
