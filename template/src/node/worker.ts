/**
 * 随包 Node worker 的业务实现（可选能力，ghost.json 声明 node 后才会被打包和启动）。
 * 拥有本机完整权限：每个子进程、文件监听、定时器、Socket 都必须登记到 disposers，
 * dispose() 时统一释放；本地 IPC 文件放在当前用户专属目录，禁止写死 /tmp 下的固定路径。
 */
import { arch, platform, version } from "node:process";
import { implement } from "@orpc/server";
import { nodeContract } from "../contract/node";
import { createFrameServer } from "../kit/relay";

export function createWorker(notify: (params: unknown) => void = () => {}) {
	const disposers: (() => void | Promise<void>)[] = [];
	const api = implement(nodeContract);
	const router = api.router({
		system: {
			info: api.system.info.handler(() => ({ node: version, platform, arch })),
		},
	});
	void notify; // 需要向 main.js 推送进度时调用 notify({ ... })

	return {
		router,
		handle: createFrameServer(router),
		async dispose() {
			for (const dispose of disposers.splice(0).reverse()) await dispose();
		},
	};
}
export type NodeRouter = ReturnType<typeof createWorker>["router"];
