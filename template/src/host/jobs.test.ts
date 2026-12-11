import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AppState, initialState } from "../contract/state";
import { createHostStore } from "../kit/store";
import { createJobRunner } from "./jobs";

describe("任务状态机", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	const setup = (state: AppState = initialState) => {
		const store = createHostStore<AppState>(state);
		const runner = createJobRunner(store, { stepMs: 100, now: () => Date.now() });
		return { store, runner };
	};

	it("按步推进直到完成", () => {
		const { store, runner } = setup();
		const job = runner.start({ title: "a", steps: 3, source: "ui" });
		vi.advanceTimersByTime(250);
		expect(store.get().jobs[0]).toMatchObject({ id: job.id, step: 2, status: "running" });
		vi.advanceTimersByTime(100);
		expect(store.get().jobs[0]).toMatchObject({ step: 3, status: "done" });
		expect(store.get().jobs[0]?.finishedAt).toBeTypeOf("number");
	});

	it("取消后不再推进；dispose 清掉所有定时器", () => {
		const { store, runner } = setup();
		const a = runner.start({ title: "a", steps: 10, source: "ui" });
		runner.start({ title: "b", steps: 10, source: "ui" });
		expect(runner.cancel(a.id)).toBe(true);
		expect(runner.cancel(a.id)).toBe(false);
		runner.dispose();
		expect(vi.getTimerCount()).toBe(0);
		expect(store.get().jobs.find((job) => job.id === a.id)?.status).toBe("cancelled");
	});

	it("最多保留 50 个任务，优先丢弃最早结束的", () => {
		const { store, runner } = setup();
		for (let index = 0; index < 50; index += 1) runner.start({ title: `t${index}`, steps: 1, source: "ui" });
		vi.advanceTimersByTime(100);
		runner.start({ title: "new", steps: 5, source: "ui" });
		expect(store.get().jobs).toHaveLength(50);
		expect(store.get().jobs.some((job) => job.title === "new")).toBe(true);
		runner.dispose();
	});

	it("重启恢复：running → failed", () => {
		const { store, runner } = setup({
			...initialState,
			jobs: [
				{
					id: crypto.randomUUID(),
					title: "x",
					source: "agent",
					status: "running",
					step: 1,
					steps: 5,
					startedAt: 1,
				},
			],
		});
		runner.recover();
		expect(store.get().jobs[0]?.status).toBe("failed");
	});
});
