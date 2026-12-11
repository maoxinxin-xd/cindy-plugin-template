/**
 * 示例业务：一个按步推进的任务队列。演示"后台权威状态机"的写法：
 * - 所有状态只经 store.update 修改，界面和 Agent 工具看到的是同一份状态；
 * - 每个定时器都登记在 timers 里，dispose 时统一清理（插件停用/热重载不留孤儿）；
 * - 后台重启后，上次没跑完的任务标记为 failed，而不是假装还在跑。
 */
import type { AppState, Job } from "../contract/state";
import type { HostStore } from "../kit/store";

const MAX_JOBS = 50;

export interface JobRunnerOptions {
	stepMs?: number;
	now?: () => number;
}

export function createJobRunner(store: HostStore<AppState>, options: JobRunnerOptions = {}) {
	const stepMs = options.stepMs ?? 400;
	const now = options.now ?? Date.now;
	const timers = new Map<string, ReturnType<typeof setInterval>>();

	const patchJob = (id: string, change: (job: Job) => Job) =>
		store.update((state) => ({ jobs: state.jobs.map((job) => (job.id === id ? change(job) : job)) }));

	const stop = (id: string) => {
		clearInterval(timers.get(id));
		timers.delete(id);
	};

	return {
		start(input: { title: string; steps?: number; source: Job["source"] }): Job {
			const job: Job = {
				id: crypto.randomUUID(),
				title: input.title,
				source: input.source,
				status: "running",
				step: 0,
				steps: input.steps ?? store.get().settings.defaultSteps,
				startedAt: now(),
			};
			store.update((state) => {
				const jobs = [job, ...state.jobs];
				// 超出上限时只丢弃最旧的已结束任务，运行中的永远保留
				while (jobs.length > MAX_JOBS) {
					const index = jobs.findLastIndex((item) => item.status !== "running");
					if (index < 0) break;
					jobs.splice(index, 1);
				}
				return { jobs };
			});
			timers.set(
				job.id,
				setInterval(() => {
					patchJob(job.id, (current) => {
						if (current.status !== "running") return current;
						const step = current.step + 1;
						if (step < current.steps) return { ...current, step };
						stop(job.id);
						return { ...current, step, status: "done", finishedAt: now() };
					});
				}, stepMs),
			);
			return job;
		},

		cancel(id: string): boolean {
			const job = store.get().jobs.find((item) => item.id === id);
			if (job?.status !== "running") return false;
			stop(id);
			patchJob(id, (current) => ({ ...current, status: "cancelled", finishedAt: now() }));
			return true;
		},

		clearFinished(): number {
			const before = store.get().jobs.length;
			store.update((state) => ({ jobs: state.jobs.filter((job) => job.status === "running") }));
			return before - store.get().jobs.length;
		},

		/** 等待任务结束；期间每推进一步回调一次（Agent 工具用它上报进度）。 */
		waitFor(id: string, signal: AbortSignal, onStep?: (job: Job) => void): Promise<Job> {
			return new Promise((resolve, reject) => {
				const check = () => {
					const job = store.get().jobs.find((item) => item.id === id);
					if (!job) {
						off();
						reject(new Error("任务已被移除"));
						return;
					}
					if (job.status === "running") {
						onStep?.(job);
						return;
					}
					off();
					resolve(job);
				};
				const off = store.subscribe(check);
				signal.addEventListener(
					"abort",
					() => {
						off();
						reject(signal.reason);
					},
					{ once: true },
				);
				check();
			});
		},

		/** 后台启动时调用：上次中断的任务不可能还在跑。 */
		recover() {
			const interrupted = store.get().jobs.some((job) => job.status === "running");
			if (!interrupted) return;
			store.update((state) => ({
				jobs: state.jobs.map((job) =>
					job.status === "running" ? { ...job, status: "failed" as const, finishedAt: now() } : job,
				),
			}));
		},

		dispose() {
			for (const timer of timers.values()) clearInterval(timer);
			timers.clear();
		},
	};
}
export type JobRunner = ReturnType<typeof createJobRunner>;
