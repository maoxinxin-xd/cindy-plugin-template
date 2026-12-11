#!/usr/bin/env node
/**
 * [kit · 由模板仓同步] 构建产物冒烟：pnpm smoke（先 pnpm build）。
 * 用一个最小的假宿主加载 dist/package/main.js（与 Cindy 里同一份 IIFE），检查：
 *   1. 启动不抛错、不依赖沙箱里没有的全局；
 *   2. ghost.json 声明的每个工具都已注册并能交卷（发一个非法参数，期望业务错误而不是 UNKNOWN_TOOL）；
 *   3. 未声明的工具返回 UNKNOWN_TOOL；
 *   4. 页面 html 都在包里；pagehide 后能干净停止；
 *   5. 声明了 node 时，再跑 node/worker.cjs 的 stdio 冒烟测试。
 * 不调用任何业务逻辑，所以不会产生副作用。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = resolve(root, "dist/package");
const fail = (message) => {
	console.error(`✗ 冒烟失败：${message}`);
	process.exit(1);
};
if (!existsSync(resolve(pkg, "ghost.json"))) fail("没有 dist/package，先 pnpm build");
const ghost = JSON.parse(readFileSync(resolve(pkg, "ghost.json"), "utf8"));

for (const page of [ghost.mainView?.html, ghost.panel?.html, ghost.taskView?.html, ghost.settingsHtml].filter(Boolean))
	if (!existsSync(resolve(pkg, page))) fail(`页面 ${page} 不在包里`);

// ── 假宿主：只提供 main.js 沙箱里真实存在的东西 ──
const listeners = [];
const sent = [];
const pagehide = [];
let kv = {};
const cindy = {
	onHostMessage: (listener) => listeners.push(listener),
	send: async (message) => {
		sent.push(message);
		return { ok: true };
	},
	request: async ({ kind }) =>
		kind === "app-context" ? { ok: true, context: { region: "global", locale: "en" } } : { ok: false },
	confirm: async () => ({ ok: true, confirmed: false }),
};
const json = (body, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fakeFetch = async (url, init = {}) => {
	const path = String(url);
	if (path === "/kv") {
		if ((init.method ?? "GET") === "GET") return json(kv);
		kv = JSON.parse(init.body);
		return new Response(null, { status: 204 });
	}
	if (path === "/app-context") return json({ ok: true, context: { region: "global", locale: "en" } });
	return json({ error: "NOT_FOUND" }, 404);
};
// main.js 跑在浏览器沙箱：给它 Node 里与浏览器同名的 Web 标准全局，刻意不给 Node 专有全局，
// 这样误用 process / Buffer / require 会在这里直接暴露。
const NODE_ONLY = new Set([
	"process",
	"Buffer",
	"global",
	"require",
	"module",
	"exports",
	"setImmediate",
	"clearImmediate",
	"__filename",
	"__dirname",
]);
const sandbox = Object.fromEntries(
	Object.getOwnPropertyNames(globalThis)
		.filter((name) => !NODE_ONLY.has(name) && name !== "globalThis")
		.map((name) => [name, globalThis[name]]),
);
Object.assign(sandbox, {
	cindy,
	fetch: fakeFetch,
	addEventListener: (type, listener) => type === "pagehide" && pagehide.push(listener),
	removeEventListener: () => {},
});
sandbox.globalThis = sandbox;
sandbox.self = sandbox;

const code = readFileSync(resolve(pkg, ghost.entry ?? "main.js"), "utf8");
try {
	vm.runInNewContext(code, sandbox, { filename: "main.js" });
} catch (error) {
	fail(`main.js 启动抛错：${error instanceof Error ? error.message : error}`);
}

const call = (tool, args) =>
	new Promise((done) => {
		const callId = `smoke-${tool}`;
		for (const listener of listeners) listener({ type: "tool-call", tool, callId, args });
		const started = Date.now();
		const poll = setInterval(() => {
			const result = sent.find((message) => message.type === "tool-result" && message.callId === callId);
			if (result || Date.now() - started > 5000) {
				clearInterval(poll);
				done(result);
			}
		}, 10);
	});

await new Promise((r) => setTimeout(r, 50));
if (listeners.length === 0) fail("main.js 没有注册 onHostMessage（工具不会被派发）");

for (const tool of ghost.tools ?? []) {
	const result = await call(tool.name, { __smoke_unknown_field__: true });
	if (!result) fail(`工具 ${tool.name} 5s 内没有交卷`);
	if (result.ok) fail(`工具 ${tool.name} 接受了未声明的参数（入参应为严格对象）`);
	if (result.errorCode === "UNKNOWN_TOOL") fail(`ghost.json 声明了 ${tool.name}，但 main.js 没有注册`);
}
const unknown = await call("__smoke_not_a_tool__", {});
if (unknown?.errorCode !== "UNKNOWN_TOOL") fail("未知工具没有返回 UNKNOWN_TOOL");

for (const listener of pagehide) listener();
await new Promise((r) => setTimeout(r, 400));
console.log(`✓ main.js 冒烟通过：${(ghost.tools ?? []).length} 个工具已注册并交卷`);

if (ghost.node) {
	const vitest = resolve(root, "node_modules/.bin", process.platform === "win32" ? "vitest.cmd" : "vitest");
	execFileSync(vitest, ["run", "src/node/stdio.test.ts"], { cwd: root, stdio: "inherit" });
}
process.exit(0);
