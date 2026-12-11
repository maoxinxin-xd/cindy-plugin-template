#!/usr/bin/env node
/**
 * Cindy 源码助手：pnpm cindy:source [status|fetch|paths|show <path>] [--ref <tag|commit>]
 *
 *   status   当前源码目录、分支、最新 tag，以及 CINDY_HOST_VERSION 对应的 tag 是否存在（默认）
 *   fetch    git fetch --tags origin（只更新远程引用，不切换、不改动你的工作分支）
 *   paths    列出插件相关源码路径，并检查在 --ref（默认宿主版本 tag，其次 origin/main）是否存在
 *   show     打印某个文件在 --ref 下的内容：pnpm cindy:source show packages/plugin-protocol/src/manifest.ts
 *
 * 所有读取都用 git show <ref>:<path>，不会 checkout，不影响源码目录里正在进行的工作。
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { color, loadEnv, parseArgs } from "./lib/env.mjs";

const args = parseArgs(process.argv.slice(2));
const env = loadEnv();
const dir = env.CINDY_SOURCE_DIR;
const [command = "status", target] = args._;

const git = (...gitArgs) => spawnSync("git", ["-C", dir, ...gitArgs], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const out = (...gitArgs) => {
	const result = git(...gitArgs);
	return result.status === 0 ? result.stdout.trim() : "";
};

if (!dir || !existsSync(dir)) {
	console.error(color.bad(`✗ CINDY_SOURCE_DIR 不存在：${dir || "(未设置)"}`));
	console.error(`  在 .env 里设置，或先克隆：git clone ${env.CINDY_REPO_URL || "https://github.com/makecindy/cindy.git"} <目录>`);
	process.exit(1);
}

const hostTag = env.CINDY_HOST_VERSION ? `v${env.CINDY_HOST_VERSION.replace(/^v/, "")}` : "";
const tagExists = (tag) => tag && git("rev-parse", "--verify", "-q", `${tag}^{commit}`).status === 0;
const resolveRef = () => {
	if (typeof args.ref === "string") return args.ref;
	if (tagExists(hostTag)) return hostTag;
	if (tagExists(`${hostTag}-beta`)) return `${hostTag}-beta`;
	return "origin/main";
};

switch (command) {
	case "fetch": {
		console.log(color.dim(`git -C ${dir} fetch --tags --prune origin`));
		const result = spawnSync("git", ["-C", dir, "fetch", "--tags", "--prune", "origin"], { stdio: "inherit" });
		process.exit(result.status ?? 1);
		break;
	}
	case "paths": {
		const ref = resolveRef();
		console.log(`插件相关源码（ref: ${ref}）：`);
		for (const path of env.CINDY_PLUGIN_SOURCE_PATHS_LIST) {
			const ok = git("cat-file", "-e", `${ref}:${path.replace(/\/$/, "")}`).status === 0;
			console.log(`  ${ok ? color.ok("✓") : color.bad("✗")} ${path}`);
		}
		break;
	}
	case "show": {
		if (!target) {
			console.error("用法：pnpm cindy:source show <相对路径> [--ref <tag>]");
			process.exit(1);
		}
		const result = git("show", `${resolveRef()}:${target}`);
		if (result.status !== 0) {
			console.error(color.bad(result.stderr.trim()));
			process.exit(1);
		}
		process.stdout.write(result.stdout);
		break;
	}
	default: {
		const tags = out("tag", "--list", "v*", "--sort=-creatordate").split("\n").filter(Boolean);
		const stable = tags.find((tag) => !tag.includes("-"));
		console.log(`源码目录   ${dir}`);
		console.log(`当前分支   ${out("branch", "--show-current") || "(detached)"}  ${color.dim(out("log", "-1", "--format=%h %cs"))}`);
		console.log(`origin/main ${out("log", "-1", "--format=%h %cs %s", "origin/main")}`);
		console.log(`最新 tag   ${tags[0] ?? "-"}（最新稳定 ${stable ?? "-"}）`);
		if (hostTag) {
			const ref = resolveRef();
			const exact = ref === hostTag;
			console.log(
				`宿主版本   ${hostTag} → ${exact ? color.ok(ref) : color.warn(`${ref}（没有精确 tag，按最接近的引用核对，结论需注明）`)}`,
			);
		} else console.log(color.warn("宿主版本   未设置 CINDY_HOST_VERSION（在 Cindy「关于」里查看后写进 .env）"));
		console.log(color.dim("\n提示：pnpm cindy:source fetch 更新远程引用；读取一律用 git show，不切换分支。"));
	}
}
