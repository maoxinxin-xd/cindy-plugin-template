/**
 * [kit · 由模板仓同步，勿在插件里改] main.js 沙箱里的全局 `cindy` 的类型。
 *
 * 只收录模板用到、且已在随包手册核对过的子集；新增调用前先查手册对应章节
 * （ghost_forge_guide / Cindy 源码 apps/desktop/src/preload/ghostPreload.ts），
 * 再在 CindyExtra 里补类型，不要用 any 绕过。字段以执行宿主版本为准。
 */

export type HostMessage =
	| {
			type: "tool-call";
			tool: string;
			callId: string;
			args: Record<string, unknown> & { attachments?: string[]; session_context?: SessionContext };
	  }
	| { type: "event"; name: "node-notification"; method: string; params?: unknown; entry?: string }
	| { type: "event"; name: "node-status"; state: "starting" | "running" | "stopped" | "crashed"; entry?: string }
	| { type: "event"; name: string; [key: string]: unknown }
	| { type: "host-context-changed"; ok: true; context: AppContext };

/** 声明 "sessionContext": true 后宿主注入的任务元信息（§4.13）；只是位置信息，不授予文件权限。 */
export interface SessionContext {
	session_id?: string;
	workdir?: string;
	/** false 时 workdir 是远端路径，绝不能当本机路径读写。 */
	workdir_is_local?: boolean;
	/** true 时只允许只读操作。 */
	workdir_is_read_only?: boolean;
	[key: string]: unknown;
}

export interface AppContext {
	region: "cn" | "global";
	locale: "zh-CN" | "en" | "ja" | "ko";
	uiLocale?: string;
	organization?: { id: string };
}

export type ToolResultMessage =
	| { type: "tool-result"; callId: string; ok: true; result: unknown; images?: { data: string }[] }
	| { type: "tool-result"; callId: string; ok: false; errorCode?: string; message: string };

export interface ToolProgressMessage {
	type: "tool-progress";
	callId: string;
	progress?: number;
	total?: number;
	message?: string;
}

export interface NotifyMessage {
	type: "notify";
	text: string;
	tone?: "info" | "success" | "warning" | "error";
}

export interface OneshotTextRequest {
	type: "cindy-request";
	kind: "oneshot_text";
	prompt: string;
	expectJson?: boolean;
	maxTokens?: number;
	callId?: string;
}

export interface NodeRequest {
	method: string;
	params?: Record<string, unknown>;
	entry?: string;
	callId?: string;
	cancelWithCall?: boolean;
	timeoutMs?: number;
	maxTotalMs?: number;
}

export type NodeResponse = { ok: true; result: unknown } | { ok: false; errorCode?: string; message: string };

export interface ConfirmRequest {
	body: string;
	confirmText?: string;
	cancelText?: string;
	danger?: boolean;
}

export type ConfirmResponse = { ok: true; confirmed: boolean } | { ok: false; errorCode: string; message?: string };

export interface CindyBrain {
	onHostMessage(listener: (message: HostMessage) => void): void;
	send(message: ToolResultMessage | ToolProgressMessage): Promise<unknown> | undefined;
	send(message: NotifyMessage): Promise<{ ok: boolean; message?: string }>;
	send(message: OneshotTextRequest): Promise<{ ok: boolean; text?: string; errorCode?: string; message?: string }>;
	request(input: { kind: "app-context" }): Promise<{ ok: boolean; context?: AppContext }>;
	/** 需在 ghost.json 声明 "confirm": true（§4.18）。ok:true 只代表问到了，答案看 confirmed。 */
	confirm?(input: ConfirmRequest): Promise<ConfirmResponse>;
	/** 需在 ghost.json 声明 node（§4.12）。 */
	node?: { request(input: NodeRequest): Promise<NodeResponse> };
}

/** 读取宿主注入的全局对象；在 main.js 以外调用会直接抛错，防止误用。 */
export function getCindy(): CindyBrain {
	const value = (globalThis as { cindy?: CindyBrain }).cindy;
	if (!value) throw new Error("cindy 全局对象不存在：这段代码只能运行在 main.js（或开发模拟宿主）里");
	return value;
}

/**
 * Cindy 的 onHostMessage 只登记一个监听；kit 在这里做一次多路分发，
 * 让工具、Node 通知、语言变更等模块各自订阅、各自释放。
 */
export function createHostMessages(cindy: CindyBrain) {
	const listeners = new Set<(message: HostMessage) => void>();
	cindy.onHostMessage((message) => {
		for (const listener of listeners) listener(message);
	});
	return {
		on(listener: (message: HostMessage) => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}
export type HostMessages = ReturnType<typeof createHostMessages>;
