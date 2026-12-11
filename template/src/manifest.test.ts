/**
 * ghost.json 与源码的一致性。改了工具入参（src/contract/tools.ts）后运行
 * `pnpm test:update-manifest` 自动回写 ghost.json 的 tools[].parameters。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLUGIN_ID } from "./contract/meta";
import { createHost } from "./host/host";
import { toolParameters } from "./kit/tools";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const ghostPath = new URL("../ghost.json", import.meta.url);

interface Manifest {
	id: string;
	version: string;
	schemaVersion: number;
	minCindyVersion?: string;
	locales?: Record<string, string>;
	tools?: { name: string; description: string; parameters: Record<string, unknown> }[];
}

const ghost = read("../ghost.json") as Manifest;
const pkg = read("../package.json") as { version: string };

const resolvePointer = (schema: unknown, pointer: string) =>
	pointer
		.split("/")
		.slice(1)
		.reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], schema);

describe("ghost.json", () => {
	it("身份与版本", () => {
		expect(ghost.id).toBe(PLUGIN_ID);
		expect(ghost.schemaVersion).toBe(3);
		expect(ghost.version).toBe(pkg.version);
		expect(ghost.minCindyVersion).toMatch(/^\d+\.\d+\.\d+/);
	});

	it("工具清单与源码一致", async () => {
		const host = await createHost();
		await host.dispose();
		const expected = host.tools.map((tool) => ({ name: tool.name, parameters: toolParameters(tool) }));

		if (process.env.UPDATE_MANIFEST) {
			const text = JSON.parse(readFileSync(ghostPath, "utf8")) as Manifest;
			text.tools = expected.map(({ name, parameters }) => ({
				name,
				description: text.tools?.find((tool) => tool.name === name)?.description ?? "TODO：写给 Agent 的工具说明",
				parameters,
			}));
			writeFileSync(ghostPath, `${JSON.stringify(text, null, "\t")}\n`);
			return;
		}

		expect(ghost.tools?.map(({ name, parameters }) => ({ name, parameters }))).toEqual(expected);
		for (const tool of ghost.tools ?? []) expect(tool.description.length, tool.name).toBeGreaterThan(10);
	});

	it("翻译覆盖每个工具，参数指针都能解析", () => {
		expect(ghost.locales?.en).toBeDefined();
		for (const [locale, path] of Object.entries(ghost.locales ?? {})) {
			const messages = read(`../${path}`) as {
				name?: string;
				tools?: Record<string, { description?: string; parameters?: Record<string, unknown> }>;
			};
			expect(messages.name, locale).toBeTruthy();
			for (const tool of ghost.tools ?? []) {
				const translated = messages.tools?.[tool.name];
				if (locale === "en") expect(translated?.description, `${locale}:${tool.name}`).toBeTruthy();
				for (const pointer of Object.keys(translated?.parameters ?? {}))
					expect(resolvePointer(tool.parameters, pointer), `${locale}:${tool.name}${pointer}`).toBeDefined();
			}
		}
	});
});
