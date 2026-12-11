/**
 * 构建产物冒烟：真实拉起 dist/package/node/worker.cjs，按宿主的方式（JSON-RPC over stdio）调用。
 * 只在 ghost.json 声明了 node 且已 `pnpm build` 时运行；否则自动跳过。
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ContractRouterClient } from "@orpc/contract";
import { expect, it } from "vitest";
import type { NodeContract } from "../contract/node";
import { createRelayClient } from "../kit/relay";

const worker = fileURLToPath(new URL("../../dist/package/node/worker.cjs", import.meta.url));

it.skipIf(!existsSync(worker))("worker.cjs 按 JSON-RPC stdio 应答并在 stdin 关闭后退出", async () => {
	const child = spawn(process.execPath, [worker], { stdio: ["pipe", "pipe", "inherit"] });
	const waiting = new Map<number, (frame: string) => void>();
	let buffer = "";
	let nextId = 0;
	child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
		buffer += chunk;
		for (let index = buffer.indexOf("\n"); index >= 0; index = buffer.indexOf("\n")) {
			const message = JSON.parse(buffer.slice(0, index)) as { id: number; result: { frame: string } };
			buffer = buffer.slice(index + 1);
			waiting.get(message.id)?.(message.result.frame);
		}
	});
	const client = createRelayClient<ContractRouterClient<NodeContract>>(
		(frame) =>
			new Promise((resolve) => {
				const id = ++nextId;
				waiting.set(id, resolve);
				child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method: "orpc", params: { frame } })}\n`);
			}),
	);

	expect(await client.system.info()).toMatchObject({ node: process.version, platform: process.platform });
	child.stdin.end();
	expect(await new Promise((resolve) => child.on("exit", resolve))).toBe(0);
});
