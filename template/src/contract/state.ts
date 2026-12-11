import { z } from "zod";

/**
 * 后台（main.js）持有的权威状态。界面只是它的投影：
 * 先拉 Snapshot，再按 revision 接收 Delta（顶层字段整体替换）。
 * 状态要小（会整体写入 /kv，上限 64KB）；大数据放 library / 媒体，用 id 引用。
 */
export const jobStatus = z.enum(["running", "done", "failed", "cancelled"]);
export type JobStatus = z.infer<typeof jobStatus>;

export const job = z.object({
	id: z.uuid(),
	title: z.string().min(1).max(80),
	source: z.enum(["ui", "agent"]),
	status: jobStatus,
	step: z.number().int().nonnegative(),
	steps: z.number().int().min(1).max(20),
	startedAt: z.number().int(),
	finishedAt: z.number().int().optional(),
});
export type Job = z.infer<typeof job>;

export const settings = z.object({
	/** 新任务的默认步数 */
	defaultSteps: z.number().int().min(1).max(20),
});
export type Settings = z.infer<typeof settings>;

export const appState = z.object({
	jobs: z.array(job).max(50),
	settings,
});
export type AppState = z.infer<typeof appState>;

export const initialState: AppState = {
	jobs: [],
	settings: { defaultSteps: 5 },
};

/** 只有这些顶层字段会写入 /kv；运行中的任务在后台重启后标记为失败。 */
export const persistedKeys = ["jobs", "settings"] as const satisfies readonly (keyof AppState)[];
