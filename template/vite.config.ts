/**
 * [kit · 由模板仓同步] 界面构建 + 浏览器联调服务器。
 * - root = src：界面在 /webview/，模拟宿主在 /dev/；
 * - 构建产物：dist/package/webview/index.html + webview/assets/*（相对路径，零外链）；
 * - __CINDY_NODE__ 由 ghost.json 是否声明 node 决定。
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { cindyDevHost } from "./src/dev/vite-plugin.ts";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const ghost = JSON.parse(readFileSync(here("./ghost.json"), "utf8")) as { node?: unknown };
const hasNode = Boolean(ghost.node);

export default defineConfig({
	root: here("./src"),
	base: "./",
	publicDir: false,
	plugins: [react(), tailwindcss(), cindyDevHost({ root: here("."), hasNode })],
	define: { __CINDY_NODE__: JSON.stringify(hasNode) },
	server: {
		host: "127.0.0.1",
		port: Number(process.env.PORT ?? 5173),
		watch: { ignored: ["**/.dev-data/**", "**/dist/**"] },
	},
	build: {
		outDir: here("./dist/package"),
		emptyOutDir: false,
		assetsDir: "webview/assets",
		assetsInlineLimit: 0,
		modulePreload: { polyfill: false },
		target: "es2022",
		// 插件界面随包加载、不走网络，单包体积不是瓶颈；超过 1.5MB 再考虑拆分。
		chunkSizeWarningLimit: 1500,
		rolldownOptions: {
			input: { webview: here("./src/webview/index.html") },
		},
	},
});
