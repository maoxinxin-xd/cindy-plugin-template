/**
 * [kit · 由模板仓同步，勿在插件里改] 浏览器里的假 `cindy` 全局对象（只在 pnpm dev 使用）。
 *
 * 只模拟模板用到的子集，行为尽量贴近宿主契约：
 * - 工具调用由页面上的 `cindyDev.tool(name, args)` 发起，经 dev 频道送进来；
 * - confirm 用浏览器原生确认框代替宿主确认框；
 * - node.request 走 /__dev/node；模型类请求一律返回 NO_CANDIDATE。
 * 需要模拟更多宿主能力时在这里补，并保持与真实返回形状一致。
 */
import type { CindyBrain, HostMessage } from "../kit/cindy";

export type DevMessage =
	| { kind: "tool-call"; callId: string; tool: string; args: Record<string, unknown> }
	| { kind: "tool-result"; callId: string; ok: boolean; [key: string]: unknown }
	| { kind: "tool-progress"; callId: string; progress?: number; total?: number; message?: string }
	| { kind: "notify"; text: string; tone?: string };

export function devChannelName(pluginId: string) {
	return `${pluginId}:dev`;
}

export function createMockCindy(options: { pluginId: string; hasNode: boolean }) {
	const dev = new BroadcastChannel(devChannelName(options.pluginId));
	let listener: ((message: HostMessage) => void) | null = null;
	const emit = (message: HostMessage) => listener?.(message);

	dev.onmessage = ({ data }: MessageEvent<DevMessage>) => {
		if (data.kind === "tool-call") emit({ type: "tool-call", tool: data.tool, callId: data.callId, args: data.args });
	};

	const cindy = {
		onHostMessage(next: (message: HostMessage) => void) {
			listener = next;
		},
		async send(message: { type: string; [key: string]: unknown }) {
			switch (message.type) {
				case "tool-result":
				case "tool-progress": {
					const { type, ...rest } = message;
					dev.postMessage({ kind: type, ...rest });
					return { ok: true };
				}
				case "notify":
					console.info(`[cindy notify:${String(message.tone ?? "info")}] ${String(message.text)}`);
					dev.postMessage({ kind: "notify", text: message.text, tone: message.tone });
					return { ok: true };
				case "cindy-request":
					return { ok: false, errorCode: "NO_CANDIDATE", message: "开发模拟宿主没有可用模型" };
				default:
					return { ok: false, message: `模拟宿主未实现 ${message.type}` };
			}
		},
		async request(input: { kind: string }) {
			if (input.kind !== "app-context") return { ok: false };
			return (await fetch("/app-context")).json();
		},
		async confirm(input: { body: string }) {
			return { ok: true, confirmed: window.top?.confirm(input.body) ?? false };
		},
		node: options.hasNode
			? {
					async request(input: { method: string; params?: Record<string, unknown> }) {
						if (input.method !== "orpc") return { ok: false, message: "模拟宿主只转发 orpc 方法" };
						const response = await fetch("/__dev/node", {
							method: "POST",
							body: JSON.stringify(input.params ?? {}),
						});
						return response.json();
					},
				}
			: undefined,
	} as unknown as CindyBrain;

	return {
		cindy,
		emit,
		dispose: () => dev.close(),
	};
}
