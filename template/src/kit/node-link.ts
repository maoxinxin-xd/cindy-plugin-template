/**
 * [kit · 由模板仓同步，勿在插件里改] main.js ↔ 随包 Node worker 的 oRPC 契约桥。
 *
 * 线路：main.js 的 oRPC 客户端 → cindy.node.request({ method: "orpc", params: { frame } })
 *      → 宿主经 JSON-RPC stdio 转给 worker → createFrameServer(nodeRouter) → 原路返回。
 * worker 主动推送（进度等）用 JSON-RPC notification，宿主转成 main.js 的
 * `{ type: "event", name: "node-notification", method, params }`。
 *
 * 本文件不引用任何 Node API；worker 端的 stdio 循环在 node-stdio.ts。
 */
import { z } from "zod";
import type { CindyBrain, HostMessages } from "./cindy";
import { frame } from "./protocol";
import { createRelayClient, type Exchange } from "./relay";

export const NODE_RPC_METHOD = "orpc";
export const NODE_EVENT_METHOD = "event";

export const nodeRpcParams = z.object({ frame });
export const nodeRpcResult = z.object({ frame });

export class NodeUnavailableError extends Error {
	constructor(message = "本插件未启用随包 Node 能力（ghost.json 缺少 node 声明）") {
		super(message);
		this.name = "NodeUnavailableError";
	}
}

/** main.js 一侧：得到一个以 nodeContract 为类型的客户端。 */
export function createNodeClient<T extends object>(
	cindy: Pick<CindyBrain, "node">,
	options: { timeoutMs?: number; callId?: string } = {},
): T {
	const exchange: Exchange = async (input, signal) => {
		if (!cindy.node) throw new NodeUnavailableError();
		signal.throwIfAborted();
		const response = await cindy.node.request({
			method: NODE_RPC_METHOD,
			params: { frame: input },
			timeoutMs: options.timeoutMs ?? 30_000,
			...(options.callId ? { callId: options.callId } : {}),
		});
		if (!response.ok) throw new Error(response.message || "Node 工作进程不可用");
		const parsed = nodeRpcResult.safeParse(response.result);
		if (!parsed.success) throw new Error("Node 工作进程返回了无法识别的结果");
		return parsed.data.frame;
	};
	return createRelayClient<T>(exchange, { timeoutMs: options.timeoutMs ?? 30_000 });
}

/** main.js 一侧：订阅 worker 推送的事件。 */
export function onNodeEvent(messages: HostMessages, listener: (params: unknown) => void) {
	return messages.on((message) => {
		if (message.type === "event" && message.name === "node-notification" && message.method === NODE_EVENT_METHOD)
			listener(message.params);
	});
}
