#!/usr/bin/env node
/**
 * 模板自检：pnpm verify [--keep]
 * 修改 template/ 或 template-manual/ 之后运行。在临时目录里各生成一个普通插件、一个带 Node worker
 * 的插件、一个只含手册的插件，依次跑 check → build →（构建产物冒烟测试）。全部通过才算模板可用。
 * 另外断言两份模板里的 scripts/lib/manual.mjs 完全一致（手册体检只维护一份逻辑）。
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { color, parseArgs, ROOT } from "./lib/env.mjs";

const args = parseArgs(process.argv.slice(2));
const workspace = mkdtempSync(join(tmpdir(), "cindy-template-verify-"));
const variants = [
	{ id: "verify-plain", flags: [], smoke: true },
	{ id: "verify-node", flags: ["--node"], smoke: true },
	{ id: "verify-manual", flags: ["--manual"], smoke: false },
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
const sameManualLib =
	readFileSync(join(ROOT, "template/scripts/lib/manual.mjs"), "utf8") ===
	readFileSync(join(ROOT, "template-manual/scripts/lib/manual.mjs"), "utf8");
console.log(`\n手册体检模块两份一致：${sameManualLib ? color.ok("✓") : color.bad("✗ template/ 与 template-manual/ 的 scripts/lib/manual.mjs 不一致，先同步")}`);
ok &&= sameManualLib;

for (const { id, flags, smoke } of variants) {
	if (!ok) break;
	console.log(`\n${id}`);
	const app = join(workspace, id);
	ok &&=
		step("pnpm new", process.execPath, [join(ROOT, "scripts/new.mjs"), id, "--name", "自检插件", "--no-git", ...flags], ROOT) &&
		step("pnpm check", "pnpm", ["check"], app) &&
		step("pnpm build", "pnpm", ["build"], app) &&
		(!smoke || step("构建产物冒烟", "pnpm", ["smoke"], app));
	if (!ok) break;
}

// 反向检查：手册里放脚本、放超大文件，体检必须拒绝
if (ok) {
	console.log("\nverify-manual 反向检查");
	const app = join(workspace, "verify-manual");
	const unit = join(app, "manual/getting-started");
	const expectReject = (label, file, content) => {
		writeFileSync(join(unit, file), content);
		const result = spawnSync("pnpm", ["check"], { cwd: app, encoding: "utf8" });
		rmSync(join(unit, file), { force: true });
		const rejected = result.status !== 0;
		console.log(`  ${rejected ? color.ok("✓") : color.bad("✗")} ${label}${rejected ? "" : "（应当被拒绝却通过了）"}`);
		return rejected;
	};
	ok = expectReject("手册里的 .sh 被拒绝", "x.sh", "echo hi\n") && expectReject("超过 64KB 的文件被拒绝", "big.md", "a".repeat(64 * 1024 + 1)) && expectReject("悬空的 ghost_manual 路径被拒绝", "dead.md", '见 ghost_manual({ ghost_id: "x", path: "getting-started/nope.md" })\n');
}

if (args.keep || !ok) console.log(color.dim(`\n临时目录保留在 ${workspace}`));
else rmSync(workspace, { recursive: true, force: true });
console.log(ok ? color.ok("\n✓ 模板自检通过") : color.bad("\n✗ 模板自检失败"));
process.exit(ok ? 0 : 1);
