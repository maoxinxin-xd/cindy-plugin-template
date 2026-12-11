import { oc } from "@orpc/contract";
import { z } from "zod";
import { snapshotOf } from "../kit/protocol";
import { appState, job, settings } from "./state";

/**
 * 界面 → 后台（main.js）的唯一契约。界面和后台都从这里取类型：
 * 后台改了入参/出参，界面立刻在类型检查里标红。
 *
 * 约定：命令只返回"受理结果"，状态变化一律经 store Delta 推回界面，
 * 不要让界面拿 RPC 返回值去自己拼状态。
 */
export const uiContract = {
	state: {
		snapshot: oc.output(snapshotOf(appState)),
	},
	jobs: {
		start: oc
			.input(
				z.object({
					title: z.string().trim().min(1).max(80),
					steps: z.number().int().min(1).max(20).optional(),
				}),
			)
			.output(job.pick({ id: true })),
		cancel: oc.input(job.pick({ id: true })).output(z.object({ cancelled: z.boolean() })),
		clearFinished: oc.output(z.object({ removed: z.number().int() })),
	},
	settings: {
		update: oc.input(settings.partial()).output(settings),
	},
	system: {
		info: oc.output(
			z.object({
				runtime: z.enum(["sandbox", "node"]),
				node: z.string().optional(),
				platform: z.string().optional(),
			}),
		),
	},
};
export type UiContract = typeof uiContract;
