/**
 * [kit · 由模板仓同步，勿在插件里改] Node worker 一侧的 JSON-RPC stdio 循环。
 *
 * 红线（宿主强制）：stdout 只能写协议消息，日志一律写 stderr；单行 ≤1MB；
 * 每个插件最多 32 条在途请求；stdin 关闭即退出并释放全部资源。
 */
import { createInterface } from "node:readline";
import { NODE_EVENT_METHOD, NODE_RPC_METHOD, nodeRpcParams } from "./node-link";

export interface StdioWorker {
	/** 处理一帧 oRPC 请求（createFrameServer(nodeRouter)）。 */
	handle(frame: string): Promise<string>;
	dispose(): void | Promise<void>;
}

const MAX_LINE_BYTES = 1_000_000;

export function serveStdio(create: (notify: (params: unknown) => void) => StdioWorker) {
	const write = (message: object) => {
		const line = `${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`;
		if (Buffer.byteLength(line) > MAX_LINE_BYTES) {
			process.stderr.write("[worker] 输出超过 1MB，已丢弃并返回错误\n");
			if ("id" in message)
				process.stdout.write(
					`${JSON.stringify({ jsonrpc: "2.0", id: (message as { id: unknown }).id, error: { code: -32000, message: "结果过大" } })}\n`,
				);
			return;
		}
		process.stdout.write(line);
	};
	const worker = create((params) => write({ method: NODE_EVENT_METHOD, params }));
	const lines = createInterface({ input: process.stdin });

	lines.on("line", async (line) => {
		let message: { id?: string | number | null; method?: string; params?: unknown };
		try {
			message = JSON.parse(line);
		} catch {
			write({ id: null, error: { code: -32700, message: "Invalid JSON" } });
			return;
		}
		const id = message.id ?? null;
		if (message.method !== NODE_RPC_METHOD) {
			if (id !== null) write({ id, error: { code: -32601, message: "Method not found" } });
			return;
		}
		const params = nodeRpcParams.safeParse(message.params);
		if (!params.success) {
			write({ id, error: { code: -32602, message: "Invalid params" } });
			return;
		}
		try {
			write({ id, result: { frame: await worker.handle(params.data.frame) } });
		} catch (error) {
			process.stderr.write(`[worker] ${error instanceof Error ? error.stack : String(error)}\n`);
			write({ id, error: { code: -32000, message: "Worker failed" } });
		}
	});

	let closing = false;
	const shutdown = async () => {
		if (closing) return;
		closing = true;
		lines.close();
		await worker.dispose();
		process.exit(0);
	};
	lines.on("close", shutdown);
	process.once("SIGTERM", shutdown);
	process.once("SIGINT", shutdown);
}
