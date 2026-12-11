#!/usr/bin/env node
/** 环境体检：pnpm check —— 工具链、环境变量、Cindy 源码、各插件的模板版本。 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { color, loadEnv, readJson, ROOT } from "./lib/env.mjs";

const env = loadEnv();
let problems = 0;
const ok = (label, detail = "") => console.log(`${color.ok("✓")} ${label}${detail ? color.dim(`  ${detail}`) : ""}`);
const bad = (label, hint) => {
	problems += 1;
	console.log(`${color.bad("✗")} ${label}${hint ? `\n    ${hint}` : ""}`);
};
const warn = (label, hint) => console.log(`${color.warn("!")} ${label}${hint ? `\n    ${hint}` : ""}`);
const version = (cmd) => {
	const result = spawnSync(cmd, ["--version"], { encoding: "utf8" });
	return result.status === 0 ? result.stdout.trim().split("\n")[0] : null;
};

console.log("工具链");
const node = process.versions.node;
Number(node.split(".")[0]) >= 22 ? ok("node", node) : bad(`node ${node}`, "需要 Node 22+");
const pnpm = version("pnpm");
pnpm ? ok("pnpm", pnpm) : bad("pnpm 未安装", "corepack enable && corepack prepare pnpm@latest --activate");
version("git") ? ok("git", version("git")) : bad("git 未安装");
version("gh") ? ok("gh", version("gh")) : warn("gh 未安装", "只有 pnpm new --gh 需要");

console.log("\n环境变量");
existsSync(join(ROOT, ".env")) ? ok(".env") : warn("没有 .env，正在使用 .env.example 的默认值", "cp .env.example .env 后按本机修改");
env.CINDY_SOURCE_DIR && existsSync(env.CINDY_SOURCE_DIR)
	? ok("CINDY_SOURCE_DIR", env.CINDY_SOURCE_DIR)
	: bad(`CINDY_SOURCE_DIR 不存在：${env.CINDY_SOURCE_DIR || "(未设置)"}`, "克隆 Cindy 源码后写进 .env");
env.CINDY_HOST_VERSION ? ok("CINDY_HOST_VERSION", env.CINDY_HOST_VERSION) : warn("CINDY_HOST_VERSION 未设置");
env.MIN_CINDY_VERSION ? ok("MIN_CINDY_VERSION", env.MIN_CINDY_VERSION) : warn("MIN_CINDY_VERSION 未设置，新插件会用 0.1.172");
env.GITHUB_OWNER ? ok("GITHUB_OWNER", env.GITHUB_OWNER) : warn("GITHUB_OWNER 未设置", "只有 pnpm new --gh 需要");

if (env.CINDY_SOURCE_DIR && existsSync(env.CINDY_SOURCE_DIR)) {
	console.log("\nCindy 源码");
	const missing = env.CINDY_PLUGIN_SOURCE_PATHS_LIST.filter(
		(path) => spawnSync("git", ["-C", env.CINDY_SOURCE_DIR, "cat-file", "-e", `origin/main:${path.replace(/\/$/, "")}`]).status !== 0,
	);
	missing.length
		? warn(`origin/main 上找不到 ${missing.length} 个插件源码路径`, `${missing.join(", ")}（源码结构可能变了，更新 .env）`)
		: ok("插件源码路径在 origin/main 上都存在", `${env.CINDY_PLUGIN_SOURCE_PATHS_LIST.length} 个`);
	const docs = env.CINDY_PLUGIN_DOCS_PATH;
	const official = env.CINDY_OFFICIAL_PLUGINS_DIR;
	if (official) existsSync(official) ? ok("官方插件参考", official) : warn(`CINDY_OFFICIAL_PLUGINS_DIR 不存在：${official}`);
	docs && spawnSync("git", ["-C", env.CINDY_SOURCE_DIR, "cat-file", "-e", `origin/main:${docs}`]).status === 0
		? ok("插件手册", `origin/main:${docs}`)
		: warn("CINDY_PLUGIN_DOCS_PATH 在源码里找不到", "也可在 Cindy 对话里用 cindy-plugin-creator Skill 读取手册");
}

console.log("\n插件");
const templateVersion = readJson(join(ROOT, "package.json")).version;
const apps = existsSync(env.APPS_DIR) ? readdirSync(env.APPS_DIR).filter((name) => existsSync(join(env.APPS_DIR, name, "ghost.json"))) : [];
if (!apps.length) console.log(color.dim("  （apps/ 下还没有插件，pnpm new <id> 创建）"));
for (const id of apps) {
	const dir = join(env.APPS_DIR, id);
	const meta = existsSync(join(dir, ".cindy-template.json")) ? readJson(join(dir, ".cindy-template.json")) : null;
	const ghost = readJson(join(dir, "ghost.json"));
	const flags = [
		`v${ghost.version}`,
		meta ? `模板 v${meta.templateVersion}` : "非模板创建",
		existsSync(join(dir, "node_modules")) ? "" : "未安装依赖",
		existsSync(join(dir, ".git")) ? "" : "无 git",
	].filter(Boolean);
	const outdated = meta && meta.templateVersion !== templateVersion;
	console.log(`  ${outdated ? color.warn("•") : color.ok("•")} ${id}  ${color.dim(flags.join(" · "))}${outdated ? color.warn("  → pnpm sync 可升级") : ""}`);
}

console.log(problems ? color.bad(`\n${problems} 项需要处理`) : color.ok("\n一切就绪"));
process.exit(problems ? 1 : 0);
