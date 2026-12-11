/**
 * [kit · 由模板仓同步，勿在插件里改] 把 oRPC 跑在"一问一答"的通道上。
 *
 * Cindy 的两段跨进程通道都是单次往返：
 *   界面 ──BroadcastChannel──▶ main.js      （本仓自己的信封，见 protocol.ts）
 *   main.js ──cindy.node.request──▶ Node     （JSON-RPC stdio，宿主转发）
 * oRPC 的 MessagePort 适配器需要双向端口，这里用"每次调用一个 MessageChannel"
 * 把它收敛成 `frame → frame` 的纯函数：调用方与服务方各自隔离 oRPC 内部 id，
 * 不同页面同时发请求也不会串号。只支持一元调用（不支持 event iterator / 二进制体）；
 * 实时数据走 store 的 Delta 事件，大文件走 Cindy library / 媒体通道。
 */
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/message-port";
import type { AnyRouter } from "@orpc/server";
import { RPCHandler } from "@orpc/server/message-port";
import { frame as frameSchema } from "./protocol";

export type Exchange = (frame: string, signal: AbortSignal) => Promise<string>;

export interface CallOptions {
	signal?: AbortSignal;
	/** 单次调用超时，缺省 15s。长任务请"发起 + 订阅进度"，不要吊着一次 RPC。 */
	timeoutMs?: number;
}

function isRequestFrame(raw: unknown): raw is string {
	if (typeof raw !== "string") return false;
	try {
		const type = (JSON.parse(raw) as { t?: number }).t;
		return type === undefined || type === 1;
	} catch {
		return false;
	}
}

// biome-ignore lint/suspicious/noExplicitAny: oRPC 客户端是递归代理，类型由调用方的契约决定
type AnyFn = (...args: any[]) => Promise<unknown>;

/**
 * 生成一个类型完整的 oRPC 客户端。每次调用：新建 MessageChannel → 截获请求帧 →
 * 交给 exchange 送往对端 → 把回复帧写回端口。
 */
export function createRelayClient<T extends object>(exchange: Exchange, defaults: { timeoutMs?: number } = {}): T {
	const call = async (path: string[], input: unknown, options: CallOptions = {}) => {
		const signals = [AbortSignal.timeout(options.timeoutMs ?? defaults.timeoutMs ?? 15_000)];
		if (options.signal) signals.push(options.signal);
		const signal = AbortSignal.any(signals);
		signal.throwIfAborted();
		const { port1, port2 } = new MessageChannel();
		try {
			const client = createORPCClient(new RPCLink({ port: port1 })) as Record<string, unknown>;
			port1.start();
			const transport = new Promise<never>((_, reject) => {
				signal.addEventListener("abort", () => reject(signal.reason), { once: true });
				port2.onmessage = ({ data }) => {
					if (!isRequestFrame(data)) return; // 取消帧等由 signal 在本地处理
					const parsed = frameSchema.safeParse(data);
					if (!parsed.success) {
						reject(new Error("请求过大：请改用文件通道传输大数据"));
						return;
					}
					exchange(parsed.data, signal).then(
						(reply) => {
							if (!signal.aborted) port2.postMessage(reply);
						},
						(error: unknown) => reject(error),
					);
				};
			});
			let target: unknown = client;
			for (const key of path) target = (target as Record<string, unknown>)[key];
			return await Promise.race([(target as AnyFn)(input, { signal }), transport]);
		} finally {
			port1.close();
			port2.close();
		}
	};

	const proxy = (path: string[]): unknown =>
		new Proxy(() => {}, {
			get: (_, key) => (typeof key === "string" && key !== "then" ? proxy([...path, key]) : undefined),
			apply: (_, __, args: unknown[]) => call(path, args[0], args[1] as CallOptions | undefined),
		});
	return proxy([]) as T;
}

/**
 * 服务端：把一帧 oRPC 请求交给 router 处理，返回一帧回复。
 * 每帧独立 MessageChannel，天然隔离不同调用方的 oRPC 内部 id。
 */
export function createFrameServer(router: AnyRouter, options: { timeoutMs?: number } = {}) {
	const handler = new RPCHandler(router);
	const timeoutMs = options.timeoutMs ?? 30_000;
	return (input: string): Promise<string> =>
		new Promise((resolve, reject) => {
			// 不是一元请求帧（没有 oRPC 内部 id / 不是请求类型）就立刻拒绝，不必等超时
			if (!isRequestFrame(input) || (JSON.parse(input) as { i?: unknown }).i === undefined) {
				reject(new Error("不是合法的 oRPC 请求帧"));
				return;
			}
			const { port1, port2 } = new MessageChannel();
			const done = () => {
				clearTimeout(timer);
				port1.close();
				port2.close();
			};
			const timer = setTimeout(() => {
				done();
				reject(new Error("后台处理超时"));
			}, timeoutMs);
			port1.onmessage = ({ data }) => {
				done();
				const parsed = frameSchema.safeParse(data);
				if (parsed.success) resolve(parsed.data);
				else reject(new Error("回复过大或不是一元 JSON 帧"));
			};
			handler.upgrade(port2);
			port2.start();
			port1.postMessage(input);
		});
}
