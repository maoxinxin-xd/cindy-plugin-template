/** [kit · 由模板仓同步] 单测：纯 Node 进程内跑完"界面 → 后台 → Node"全链路，不开窗口。 */
import { defineConfig } from "vitest/config";

export default defineConfig({
	define: { __CINDY_NODE__: "true" },
	test: {
		include: ["src/**/*.test.ts"],
		environment: "node",
		testTimeout: 10_000,
	},
});
