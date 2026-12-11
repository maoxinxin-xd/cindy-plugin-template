/**
 * 全链路内存回环：界面 oRPC 客户端 → BroadcastChannel → main.js 桥 → 路由 → 状态仓 → Delta → 界面投影；
 * Agent 工具经模拟的 onHostMessage 进出；main.js → Node worker 经模拟的 cindy.node.request。
 * 不开窗口、不启动 Cindy，几百毫秒跑完。
 */
import type { ContractRouterClient } from "@orpc/contract";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NodeContract } from "./contract/node";
import type { AppState } from "./contract/state";
import type { UiContract } from "./contract/ui";
import { createHost } from "./host/host";
import { startBrainBridge } from "./kit/brain-bridge";
import { type CindyBrain, createHostMessages, type HostMessage } from "./kit/cindy";
import { createNodeClient } from "./kit/node-link";
import { createProjection } from "./kit/projection";
import { createFrameServer, createRelayClient } from "./kit/relay";
import { createMemoryStorage } from "./kit/store";
import { serveTools } from "./kit/tools";
import { createWebviewLink } from "./kit/webview-link";
import { createWorker } from "./node/worker";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function fakeCindy(options: { confirmed?: boolean; withNode?: boolean } = {}) {
	let listener: (message: HostMessage) => void = () => {};
	const sent: { type: string; [key: string]: unknown }[] = [];
	const worker = createWorker();
	cleanups.push(() => worker.dispose());
	const cindy: CindyBrain = {
		onHostMessage: (next) => {
			listener = next;
		},
		send: ((message: { type: string }) => {
			sent.push(message);
			return Promise.resolve({ ok: true });
		}) as CindyBrain["send"],
		request: async () => ({ ok: true, context: { region: "cn", locale: "zh-CN" } }),
		confirm: async () => ({ ok: true, confirmed: options.confirmed ?? true }),
		node: options.withNode
			? {
					request: async ({ params }) => ({
						ok: true,
						result: { frame: await worker.handle(String(params?.frame)) },
					}),
				}
			: undefined,
	};
	const results = (callId: string) =>
		vi.waitFor(() => {
			const found = sent.find((message) => message.type === "tool-result" && message.callId === callId);
			if (!found) throw new Error("还没交卷");
			return found;
		});
	return { cindy, sent, emit: (message: HostMessage) => listener(message), results };
}

async function setup(
	options: { withNode?: boolean; confirmed?: boolean; storage?: ReturnType<typeof createMemoryStorage> } = {},
) {
	const pluginId = `test-${crypto.randomUUID()}`;
	const fake = fakeCindy(options);
	const host = await createHost({
		storage: options.storage ?? createMemoryStorage(),
		stepMs: 5,
		confirm: fake.cindy.confirm,
		node: options.withNode ? createNodeClient<ContractRouterClient<NodeContract>>(fake.cindy) : undefined,
	});
	const bridge = startBrainBridge({ pluginId, handle: createFrameServer(host.router), store: host.store });
	const tools = serveTools(fake.cindy, createHostMessages(fake.cindy), host.tools);
	const link = createWebviewLink({ pluginId, wake: async () => {}, resendMs: 50 });
	const rpc = createRelayClient<ContractRouterClient<UiContract>>(link.exchange);
	const projection = createProjection<AppState>({
		load: (signal) => rpc.state.snapshot(undefined, { signal }),
		subscribe: link.subscribe,
	});
	const stop = projection.start();
	cleanups.push(async () => {
		stop();
		link.close();
		tools.dispose();
		bridge.dispose();
		await host.dispose();
	});
	const state = () => projection.store.getState().snapshot?.state;
	return { host, rpc, projection, state, ...fake };
}

describe("界面 ↔ 后台", () => {
	it("快照 + Delta：界面投影与后台状态一致", async () => {
		const { rpc, host, state, projection } = await setup();
		await vi.waitFor(() => expect(projection.store.getState().phase).toBe("ready"));

		const { id } = await rpc.jobs.start({ title: "导出", steps: 3 });
		await vi.waitFor(() => expect(state()?.jobs.find((job) => job.id === id)?.status).toBe("done"));
		expect(state()).toEqual(host.store.get());
		expect(projection.store.getState().snapshot?.revision).toBe(host.store.snapshot().revision);
	});

	it("契约校验：非法入参在后台被拒绝，错误回到界面", async () => {
		const { rpc } = await setup();
		await expect(rpc.jobs.start({ title: "" })).rejects.toThrow();
		await expect(rpc.jobs.cancel({ id: "missing" })).rejects.toThrow();
	});

	it("取消与清理", async () => {
		const { rpc, state } = await setup();
		const { id } = await rpc.jobs.start({ title: "长任务", steps: 20 });
		expect(await rpc.jobs.cancel({ id })).toEqual({ cancelled: true });
		await vi.waitFor(() => expect(state()?.jobs[0]?.status).toBe("cancelled"));
		expect(await rpc.jobs.clearFinished()).toEqual({ removed: 1 });
		await vi.waitFor(() => expect(state()?.jobs).toEqual([]));
	});

	it("后台重启：持久化恢复，未跑完的任务标记失败，界面收到 hello 后重新同步", async () => {
		const storage = createMemoryStorage();
		const first = await setup({ storage });
		await first.rpc.jobs.start({ title: "跑到一半", steps: 20 });
		await first.host.dispose();

		const second = await setup({ storage });
		await vi.waitFor(() => expect(second.state()?.jobs[0]?.status).toBe("failed"));
	});
});

describe("Agent 工具", () => {
	it("run_job：上报进度并交卷", async () => {
		const { emit, results, sent, state } = await setup();
		emit({ type: "tool-call", tool: "run_job", callId: "c1", args: { title: "来自 Agent", steps: 3 } });
		const result = await results("c1");
		expect(result).toMatchObject({ ok: true, result: { status: "done" } });
		expect(sent.some((message) => message.type === "tool-progress" && message.callId === "c1")).toBe(true);
		await vi.waitFor(() => expect(state()?.jobs[0]?.source).toBe("agent"));
	});

	it("参数不合法、未知工具：返回业务错误码", async () => {
		const { emit, results } = await setup();
		emit({ type: "tool-call", tool: "run_job", callId: "c2", args: { title: "x", extra: 1 } });
		emit({ type: "tool-call", tool: "nope", callId: "c3", args: {} });
		expect(await results("c2")).toMatchObject({ ok: false, errorCode: "INVALID_ARGS" });
		expect(await results("c3")).toMatchObject({ ok: false, errorCode: "UNKNOWN_TOOL" });
	});

	it("宿主注入的 attachments / session_context 不参与严格入参校验", async () => {
		const { emit, results } = await setup();
		emit({
			type: "tool-call",
			tool: "run_job",
			callId: "c5",
			args: { title: "带上下文", steps: 1, attachments: [], session_context: { session_id: "s1" } },
		});
		expect(await results("c5")).toMatchObject({ ok: true });
	});

	it("clear_jobs：用户拒绝确认时不做改动", async () => {
		const { emit, results, rpc, state } = await setup({ confirmed: false });
		const { id } = await rpc.jobs.start({ title: "a", steps: 1 });
		await vi.waitFor(() => expect(state()?.jobs.find((job) => job.id === id)?.status).toBe("done"));
		emit({ type: "tool-call", tool: "clear_jobs", callId: "c4", args: {} });
		expect(await results("c4")).toMatchObject({ ok: false, errorCode: "USER_DECLINED" });
		expect(state()?.jobs).toHaveLength(1);
	});
});

describe("main.js ↔ Node worker", () => {
	it("经 nodeContract 调用本机能力", async () => {
		const { rpc } = await setup({ withNode: true });
		expect(await rpc.system.info()).toMatchObject({ runtime: "node", node: process.version });
	});

	it("未声明 node 时降级为沙箱", async () => {
		const { rpc } = await setup();
		expect(await rpc.system.info()).toEqual({ runtime: "sandbox" });
	});
});
