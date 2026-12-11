/**
 * [kit · 由模板仓同步] 后台打包：所有依赖收敛进单文件，安装后不依赖 node_modules。
 * - main.js：浏览器沙箱 IIFE（无 Node API）；
 * - node/worker.cjs：仅当 ghost.json 声明 node 时构建。
 */
import { readFileSync } from "node:fs";
import { defineConfig, type UserConfig } from "tsdown";

const ghost = JSON.parse(readFileSync(new URL("./ghost.json", import.meta.url), "utf8")) as { node?: unknown };
const hasNode = Boolean(ghost.node);

const shared = {
	outDir: "dist/package",
	clean: false,
	dts: false,
	minify: true,
	sourcemap: false,
	treeshake: true,
	define: { __CINDY_NODE__: JSON.stringify(hasNode) },
	// 安装包里没有 node_modules：所有依赖都打进单文件。
	deps: { alwaysBundle: [/.*/], onlyBundle: false },
} satisfies UserConfig;

const configs: UserConfig[] = [
	{
		...shared,
		entry: { main: "src/host/entry.ts" },
		format: "iife",
		platform: "browser",
		target: "es2022",
		outputOptions: { entryFileNames: "[name].js" },
	},
];

if (hasNode)
	configs.push({
		...shared,
		entry: { "node/worker": "src/node/entry.ts" },
		format: "cjs",
		platform: "node",
		target: "node22",
		outputOptions: { entryFileNames: "[name].cjs" },
	});

export default defineConfig(configs);
