/**
 * 后台装配：状态仓 + 业务模块 + oRPC 路由 + Agent 工具。
 * 所有宿主能力都以参数注入（storage / confirm / node），所以单测不需要 Cindy。
 */
import type { ContractRouterClient } from "@orpc/contract";
import { implement, ORPCError } from "@orpc/server";
import type { NodeContract } from "../contract/node";
import { type AppState, appState, initialState, persistedKeys } from "../contract/state";
import { clearJobsInput, runJobInput } from "../contract/tools";
import { uiContract } from "../contract/ui";
import type { ConfirmRequest, ConfirmResponse } from "../kit/cindy";
import { NodeUnavailableError } from "../kit/node-link";
import { createHostStore, type KeyValueStorage } from "../kit/store";
import { defineTool } from "../kit/tools";
import { createJobRunner } from "./jobs";

export interface HostDeps {
	storage?: KeyValueStorage;
	/** 宿主确认框（cindy.confirm）；缺省视为"没问到"，危险操作直接拒绝。 */
	confirm?: (request: ConfirmRequest) => Promise<ConfirmResponse>;
	/** 随包 Node worker 客户端；未声明 node 时为 undefined。 */
	node?: ContractRouterClient<NodeContract>;
	stepMs?: number;
}

export async function createHost(deps: HostDeps = {}) {
	const store = createHostStore<AppState>(initialState, {
		storage: deps.storage,
		persist: persistedKeys,
	});
	if (deps.storage) {
		const saved = appState.partial().safeParse(await deps.storage.read().catch(() => ({})));
		if (saved.success) store.update(saved.data);
	}
	const jobs = createJobRunner(store, { stepMs: deps.stepMs });
	jobs.recover();

	const api = implement(uiContract);
	const router = api.router({
		state: {
			snapshot: api.state.snapshot.handler(() => store.snapshot()),
		},
		jobs: {
			start: api.jobs.start.handler(({ input }) => ({ id: jobs.start({ ...input, source: "ui" }).id })),
			cancel: api.jobs.cancel.handler(({ input }) => ({ cancelled: jobs.cancel(input.id) })),
			clearFinished: api.jobs.clearFinished.handler(() => ({ removed: jobs.clearFinished() })),
		},
		settings: {
			update: api.settings.update.handler(({ input }) => {
				const next = { ...store.get().settings, ...input };
				store.update({ settings: next });
				return next;
			}),
		},
		system: {
			info: api.system.info.handler(async () => {
				if (!deps.node) return { runtime: "sandbox" as const };
				try {
					return { runtime: "node" as const, ...(await deps.node.system.info()) };
				} catch (error) {
					if (error instanceof NodeUnavailableError) return { runtime: "sandbox" as const };
					throw new ORPCError("NODE_UNAVAILABLE", { message: "本机能力暂时不可用，请稍后重试" });
				}
			}),
		},
	});

	const tools = [
		defineTool({
			name: "run_job",
			input: runJobInput,
			async run(input, context) {
				const started = jobs.start({ ...input, source: "agent" });
				const finished = await jobs.waitFor(started.id, context.signal, (job) =>
					context.progress({ progress: job.step, total: job.steps }),
				);
				if (finished.status === "cancelled")
					return { ok: false, errorCode: "JOB_CANCELLED", message: "用户在插件界面里取消了这个任务" };
				if (finished.status === "failed")
					return { ok: false, errorCode: "JOB_FAILED", message: "任务中断了，可以重新运行一次" };
				return {
					ok: true,
					result: {
						jobId: finished.id,
						status: finished.status,
						durationMs: (finished.finishedAt ?? Date.now()) - finished.startedAt,
					},
				};
			},
		}),
		defineTool({
			name: "clear_jobs",
			input: clearJobsInput,
			async run() {
				const finished = store.get().jobs.filter((job) => job.status !== "running").length;
				if (finished === 0) return { ok: true, result: { removed: 0 } };
				const answer = deps.confirm
					? await deps.confirm({ body: `清除 ${finished} 个已结束的任务？`, confirmText: "清除", danger: true })
					: ({ ok: false, errorCode: "UNAVAILABLE" } as const);
				if (!answer.ok)
					return { ok: false, errorCode: "CONFIRM_UNAVAILABLE", message: "没能弹出确认框，未清除任何任务" };
				if (!answer.confirmed)
					return { ok: false, errorCode: "USER_DECLINED", message: "用户没有同意清除，未做任何改动" };
				return { ok: true, result: { removed: jobs.clearFinished() } };
			},
		}),
	];

	return {
		store,
		router,
		tools,
		async dispose() {
			jobs.dispose();
			await store.flush();
			store.dispose();
		},
	};
}
export type Host = Awaited<ReturnType<typeof createHost>>;
export type UiRouter = Host["router"];
