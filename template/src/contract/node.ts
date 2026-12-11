import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * main.js → 随包 Node worker 的契约。只有 ghost.json 声明了 node 时才会被调用。
 * Node 拥有本机完整权限（文件、子进程、网络），只把确实需要本机能力的事放这里。
 */
export const nodeContract = {
	system: {
		info: oc.output(
			z.object({
				node: z.string(),
				platform: z.string(),
				arch: z.string(),
			}),
		),
	},
};
export type NodeContract = typeof nodeContract;
