#!/usr/bin/env node
/**
 * 模板自检：pnpm verify [--keep]
 * 修改 template/ 之后运行。在临时目录里各生成一个普通插件和一个带 Node worker 的插件，
 * 依次跑 pnpm install → check → build → 构建产物冒烟测试。全部通过才算模板可用。
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { color, parseArgs, ROOT } from "./lib/env.mjs";

const args = parseArgs(process.argv.slice(2));
const workspace = mkdtempSync(join(tmpdir(), "cindy-template-verify-"));
const variants = [
	{ id: "verify-plain", flags: [] },
	{ id: "verify-node", flags: ["--node"] },
];

const step = (label, cmd, cmdArgs, cwd) => {
	const started = Date.now();
	const result = spawnSync(cmd, cmdArgs, { cwd, encoding: "utf8", env: { ...process.env, APPS_DIR: workspace } });
	const seconds = ((Date.now() - started) / 1000).toFixed(1);
	if (result.status === 0) {
		console.log(`  ${color.ok("✓")} ${label} ${color.dim(`${seconds}s`)}`);
		return true;
	}
	console.log(`  ${color.bad("✗")} ${label}\n${(result.stdout + result.stderr).trim().split("\n").slice(-30).join("\n")}`);
	return false;
};

let ok = true;
for (const { id, flags } of variants) {
	console.log(`\n${id}`);
	const app = join(workspace, id);
	ok &&=
		step("pnpm new", process.execPath, [join(ROOT, "scripts/new.mjs"), id, "--name", "自检插件", "--no-git", ...flags], ROOT) &&
		step("pnpm check", "pnpm", ["check"], app) &&
		step("pnpm build", "pnpm", ["build"], app) &&
		step("构建产物冒烟", "pnpm", ["smoke"], app);
	if (!ok) break;
}

if (args.keep || !ok) console.log(color.dim(`\n临时目录保留在 ${workspace}`));
else rmSync(workspace, { recursive: true, force: true });
console.log(ok ? color.ok("\n✓ 模板自检通过") : color.bad("\n✗ 模板自检失败"));
process.exit(ok ? 0 : 1);
