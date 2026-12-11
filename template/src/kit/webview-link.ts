/**
 * [kit · 由模板仓同步，勿在插件里改] 界面一侧：唤醒后台、发请求、收事件。
 *
 * 在 Cindy 里与在浏览器联调时走的是同一条路：同源 BroadcastChannel。
 * 区别只在"谁在另一端"——Cindy 里是宿主拉起的 main.js；`pnpm dev` 时是
 * 页面里自动挂载的模拟宿主 iframe（src/dev/），加载的仍是同一份 src/host 源码。
 */
import { channelNames, type HostEvent, hostEvent, type RpcEnvelope, rpcReply } from "./protocol";
import type { Exchange } from "./relay";

export interface WebviewLinkOptions {
	pluginId: string;
	protocolVersion?: number;
	/** 唤醒后台；缺省请求同源 /wake（幂等）。 */
	wake?: (signal: AbortSignal) => Promise<void>;
	/** 没收到回复时的重发间隔，缺省 500ms；后台按 id 去重。 */
	resendMs?: number;
	channel?: (name: string) => BroadcastChannel;
}

export async function wakeBrain(signal: AbortSignal) {
	const response = await fetch("/wake", { signal });
	if (!response.ok) throw new Error("插件后台无法唤醒：请在插件页停用后重新启用");
}

export function createWebviewLink(options: WebviewLinkOptions) {
	const names = channelNames(options.pluginId, options.protocolVersion);
	const open = options.channel ?? ((name: string) => new BroadcastChannel(name));
	const wake = options.wake ?? wakeBrain;
	const resendMs = options.resendMs ?? 500;
	const rpc = open(names.rpc);
	const pending = new Map<string, { resolve: (frame: string) => void; reject: (error: Error) => void }>();
	let lastWake = 0;

	rpc.onmessage = ({ data }) => {
		const parsed = rpcReply.safeParse(data);
		if (!parsed.success) return;
		const entry = pending.get(parsed.data.id);
		if (!entry) return;
		pending.delete(parsed.data.id);
		if (parsed.data.ok) entry.resolve(parsed.data.frame);
		else entry.reject(new Error(parsed.data.error));
	};

	const ensureAwake = async (signal: AbortSignal, force = false) => {
		if (!force && Date.now() - lastWake < 5_000) return;
		await wake(signal);
		lastWake = Date.now();
	};

	const exchange: Exchange = async (frame, signal) => {
		await ensureAwake(signal);
		const id = crypto.randomUUID();
		const envelope: RpcEnvelope = { kind: "rpc", id, frame };
		return new Promise<string>((resolve, reject) => {
			let attempts = 0;
			const timer = setInterval(() => {
				attempts += 1;
				// 每约 3s 再唤醒一次：后台可能被空闲回收后又被需要
				if (attempts % 6 === 0) void ensureAwake(signal, true).catch(() => {});
				rpc.postMessage(envelope);
			}, resendMs);
			const finish = () => {
				clearInterval(timer);
				pending.delete(id);
			};
			pending.set(id, {
				resolve: (value) => {
					finish();
					resolve(value);
				},
				reject: (error) => {
					finish();
					reject(error);
				},
			});
			signal.addEventListener(
				"abort",
				() => {
					finish();
					reject(signal.reason);
				},
				{ once: true },
			);
			rpc.postMessage(envelope);
		});
	};

	const subscribe = (listener: (event: HostEvent) => void) => {
		const events = open(names.events);
		events.onmessage = ({ data }) => {
			const parsed = hostEvent.safeParse(data);
			if (parsed.success) listener(parsed.data);
		};
		return () => events.close();
	};

	return {
		exchange,
		subscribe,
		close() {
			for (const entry of pending.values()) entry.reject(new Error("连接已关闭"));
			pending.clear();
			rpc.close();
		},
	};
}
export type WebviewLink = ReturnType<typeof createWebviewLink>;
