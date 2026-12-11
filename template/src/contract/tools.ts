import { z } from "zod";

/**
 * Agent 工具的入参。描述用 .describe() 写在这里，最终会进入 ghost.json 的
 * tools[].parameters（`pnpm test:update-manifest` 回写）；工具本身的 description
 * 写在 ghost.json，英文翻译写在 locales/en.json。
 */
export const runJobInput = z
	.object({
		title: z.string().min(1).max(80).describe("任务名称，显示在界面列表中"),
		steps: z.number().int().min(1).max(20).optional().describe("任务步数，每步约 0.4 秒；省略时为 5"),
	})
	.strict();

export const clearJobsInput = z.object({}).strict();
