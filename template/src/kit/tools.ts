/**
 * [kit · 由模板仓同步，勿在插件里改] Agent 工具的注册与分发。
 *
 * - 入参用 Zod 定义；ghost.json 的 tools[].parameters 必须等于 z.toJSONSchema(input)
 *   （src/manifest.test.ts 校验，`pnpm test:update-manifest` 自动回写）。
 * - 每个工具必须交卷：成功 ok:true，失败给出业务 errorCode 与"用户能照着做"的 message。
 *   INTERNAL / TIMEOUT / GHOST_* 等是宿主保留码，插件不能使用。
 * - 运行期间自动每 45s 发一次 tool-progress 心跳，避免 330s 超时窗口误杀长任务。
 * - 宿主注入的 attachments / session_context 在校验前剥离，经 ToolContext 交给工具。
 */
import { z } from "zod";
import type { CindyBrain, HostMessages, SessionContext } from "./cindy";

export interface ToolContext {
	/** 本次调用的 callId：在途 cindy.fetch / cindy.fs / cindy-request 原样带上，交卷后作废，不要存。 */
	callId: string;
	/** 宿主注入的对话附件引用（不参与入参校验）。 */
	attachments?: string[];
	/** 声明 sessionContext 后宿主注入的任务元信息（不参与入参校验）。 */
	sessionContext?: SessionContext;
	signal: AbortSignal;
	progress(update?: { progress?: number; total?: number; message?: string }): void;
}

export type ToolOutcome = { ok: true; result: unknown } | { ok: false; errorCode: string; message: string };

export interface ToolDefinition<I extends z.ZodType = z.ZodType> {
	name: string;
	input: I;
	run(input: z.output<I>, context: ToolContext): Promise<ToolOutcome>;
}

export function defineTool<I extends z.ZodType>(definition: ToolDefinition<I>): ToolDefinition<I> {
	return definition;
}

const RESERVED = /^(GHOST_|INTERNAL$|TIMEOUT$)/;

/** ghost.json 里该工具应有的 parameters（去掉 $schema 元信息）。 */
export function toolParameters(tool: ToolDefinition): Record<string, unknown> {
	const { $schema: _ignored, ...schema } = z.toJSONSchema(tool.input) as Record<string, unknown>;
	return schema;
}

export function serveTools(
	cindy: Pick<CindyBrain, "send">,
	messages: HostMessages,
	tools: readonly ToolDefinition[],
	options: { heartbeatMs?: number } = {},
) {
	const byName = new Map(tools.map((tool) => [tool.name, tool]));
	const running = new Map<string, AbortController>();

	const finish = (callId: string, outcome: ToolOutcome) => {
		running.delete(callId);
		if (outcome.ok) void cindy.send({ type: "tool-result", callId, ok: true, result: outcome.result });
		else {
			const errorCode = RESERVED.test(outcome.errorCode) ? "PLUGIN_ERROR" : outcome.errorCode;
			void cindy.send({ type: "tool-result", callId, ok: false, errorCode, message: outcome.message });
		}
	};

	const off = messages.on(async (message) => {
		if (message.type !== "tool-call") return;
		const { callId, tool: name, args } = message;
		const tool = byName.get(name);
		if (!tool) {
			finish(callId, { ok: false, errorCode: "UNKNOWN_TOOL", message: `插件没有名为 ${name} 的工具` });
			return;
		}
		const { attachments, session_context: sessionContext, ...rest } = args ?? {};
		const parsed = tool.input.safeParse(rest);
		if (!parsed.success) {
			finish(callId, {
				ok: false,
				errorCode: "INVALID_ARGS",
				message: `参数不符合要求：${z.prettifyError(parsed.error).slice(0, 400)}`,
			});
			return;
		}
		const controller = new AbortController();
		running.set(callId, controller);
		const progress: ToolContext["progress"] = (update = {}) =>
			void cindy.send({ type: "tool-progress", callId, ...update });
		const heartbeat = setInterval(() => progress(), options.heartbeatMs ?? 45_000);
		try {
			finish(
				callId,
				await tool.run(parsed.data, { callId, attachments, sessionContext, signal: controller.signal, progress }),
			);
		} catch (error) {
			finish(callId, {
				ok: false,
				errorCode: "PLUGIN_ERROR",
				message: error instanceof Error ? error.message.slice(0, 300) : "插件执行失败，请重试",
			});
		} finally {
			clearInterval(heartbeat);
		}
	});

	return {
		dispose() {
			off();
			for (const controller of running.values()) controller.abort(new Error("插件正在停止"));
			running.clear();
		},
	};
}
