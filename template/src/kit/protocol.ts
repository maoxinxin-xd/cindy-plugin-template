/**
 * [kit · 由模板仓同步，勿在插件里改] 界面 ↔ 后台的线路协议。
 *
 * - rpc 频道：界面发 `rpc` 信封（内含一帧 oRPC 请求），后台回 `rpc-reply`。
 *   同一 id 会重发直到收到回复，后台按 id 去重，所以重发不会重复执行。
 * - events 频道：后台单向广播 `hello` / `delta` / `context`，界面据此维护投影。
 *
 * 只运行在跨运行时环境（浏览器、main.js 沙箱、Node、Vitest），不得引入 DOM 或 Node 专属 API。
 */
import { z } from "zod";

/** 单帧上限。Cindy Node 请求 params 上限 256KB，留出信封余量。 */
export const MAX_FRAME_CHARS = 200_000;

export const frame = z.string().max(MAX_FRAME_CHARS);

export const rpcEnvelope = z.object({
	kind: z.literal("rpc"),
	id: z.uuid(),
	frame,
});
export type RpcEnvelope = z.infer<typeof rpcEnvelope>;

export const rpcReply = z.discriminatedUnion("ok", [
	z.object({ kind: z.literal("rpc-reply"), id: z.uuid(), ok: z.literal(true), frame }),
	z.object({
		kind: z.literal("rpc-reply"),
		id: z.uuid(),
		ok: z.literal(false),
		error: z.string().max(500),
	}),
]);
export type RpcReply = z.infer<typeof rpcReply>;

export const snapshotMeta = z.object({
	instance: z.uuid(),
	revision: z.number().int().nonnegative(),
});

export function snapshotOf<S extends z.ZodType>(state: S) {
	return snapshotMeta.extend({ state });
}
export type Snapshot<S> = { instance: string; revision: number; state: S };

export const hostEvent = z.discriminatedUnion("kind", [
	/** 后台（重新）启动：instance 变了，界面应重新拉快照。 */
	z.object({ kind: z.literal("hello"), instance: z.uuid() }),
	/** 增量：patch 里的顶层字段整体替换；base 必须等于界面当前 revision，否则重新拉快照。 */
	z.object({
		kind: z.literal("delta"),
		instance: z.uuid(),
		base: z.number().int().nonnegative(),
		revision: z.number().int().positive(),
		patch: z.record(z.string(), z.unknown()),
	}),
	/** 宿主语言/区域变更：界面重新读取 /app-context。 */
	z.object({ kind: z.literal("context") }),
]);
export type HostEvent = z.infer<typeof hostEvent>;

export function channelNames(pluginId: string, version = 1) {
	return {
		rpc: `${pluginId}:rpc:v${version}`,
		events: `${pluginId}:events:v${version}`,
	} as const;
}
