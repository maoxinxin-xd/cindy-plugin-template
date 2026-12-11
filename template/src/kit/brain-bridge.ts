/**
 * [kit · 由模板仓同步，勿在插件里改] main.js 一侧：接住界面请求、广播状态事件。
 *
 * - rpc：按信封 id 去重（界面会重发），并发上限保护，回复缓存一段时间供重发命中。
 * - events：store 每次变更广播 Delta；启动时广播 hello，界面据此发现"后台换了实例"。
 */
import { channelNames, type HostEvent, type RpcReply, rpcEnvelope } from "./protocol";
import type { HostStore } from "./store";

export interface BrainBridgeOptions<S extends object> {
	pluginId: string;
	protocolVersion?: number;
	/** 处理一帧 oRPC 请求（通常是 createFrameServer(router)）。 */
	handle: (frame: string) => Promise<string>;
	store: HostStore<S>;
	maxInflight?: number;
	/** 便于测试注入；缺省使用全局 BroadcastChannel。 */
	channel?: (name: string) => BroadcastChannel;
}

export function startBrainBridge<S extends object>(options: BrainBridgeOptions<S>) {
	const names = channelNames(options.pluginId, options.protocolVersion);
	const open = options.channel ?? ((name: string) => new BroadcastChannel(name));
	const rpc = open(names.rpc);
	const events = open(names.events);
	const maxInflight = options.maxInflight ?? 16;
	const inflight = new Set<string>();
	const replies = new Map<string, { reply: RpcReply; at: number }>();

	const remember = (id: string, reply: RpcReply) => {
		replies.set(id, { reply, at: Date.now() });
		const cutoff = Date.now() - 60_000;
		for (const [key, entry] of replies) {
			if (replies.size <= 64 && entry.at > cutoff) break;
			replies.delete(key);
		}
	};

	rpc.onmessage = async ({ data }) => {
		const parsed = rpcEnvelope.safeParse(data);
		if (!parsed.success) return;
		const { id, frame } = parsed.data;
		const cached = replies.get(id);
		if (cached) {
			rpc.postMessage(cached.reply);
			return;
		}
		if (inflight.has(id)) return;
		if (inflight.size >= maxInflight) {
			rpc.postMessage({ kind: "rpc-reply", id, ok: false, error: "后台繁忙，请稍后重试" } satisfies RpcReply);
			return;
		}
		inflight.add(id);
		let reply: RpcReply;
		try {
			reply = { kind: "rpc-reply", id, ok: true, frame: await options.handle(frame) };
		} catch (error) {
			// 只回传通用说明；具体错误应由 oRPC 处理器以 ORPCError 形式返回，不泄露路径或凭证。
			reply = {
				kind: "rpc-reply",
				id,
				ok: false,
				error: error instanceof Error ? error.message.slice(0, 200) : "后台处理失败",
			};
		} finally {
			inflight.delete(id);
		}
		remember(id, reply);
		rpc.postMessage(reply);
	};

	const publish = (event: HostEvent) => events.postMessage(event);
	const unsubscribe = options.store.subscribe((delta) =>
		publish({ ...delta, patch: delta.patch as Record<string, unknown> }),
	);
	publish({ kind: "hello", instance: options.store.instance });

	return {
		publish,
		dispose() {
			unsubscribe();
			rpc.close();
			events.close();
		},
	};
}
