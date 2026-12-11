# __PLUGIN_NAME__

__PLUGIN_DESCRIPTION__

一个 [Cindy](https://github.com/makecindy/cindy) 插件。

## 开发

```bash
pnpm install
pnpm dev        # 浏览器打开 http://127.0.0.1:5173 ，?theme=dark / ?locale=en 切换
pnpm check      # 类型 + lint + 设计规范 + 测试
pnpm build      # 产出 dist/package/
```

在浏览器控制台模拟 Agent 调用工具：

```js
await cindyDev.tool("run_job", { title: "试一下", steps: 3 })
```

## 安装到 Cindy

`pnpm build` 后，在 Cindy 对话里让 Agent 用 `ghost_forge_install` 安装 `dist/package`（绝对路径），或用 `ghost_forge_pack` 打成 `.cindy` 文件。

## 文档

- [docs/architecture.md](docs/architecture.md)：架构与数据流
- [docs/design.md](docs/design.md)：UI 设计规范
- [AGENTS.md](AGENTS.md)：开发红线（给人和 AI 编码助手看）
