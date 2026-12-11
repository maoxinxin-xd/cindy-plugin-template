#!/usr/bin/env node
/** 列出 apps/ 下的插件：pnpm apps */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { color, loadEnv, readJson } from "./lib/env.mjs";

const env = loadEnv();
const apps = existsSync(env.APPS_DIR) ? readdirSync(env.APPS_DIR).filter((name) => existsSync(join(env.APPS_DIR, name, "ghost.json"))) : [];
if (!apps.length) {
	console.log("还没有插件：pnpm new <id> --name 中文名");
	process.exit(0);
}
for (const id of apps) {
	const ghost = readJson(join(env.APPS_DIR, id, "ghost.json"));
	const metaPath = join(env.APPS_DIR, id, ".cindy-template.json");
	const meta = existsSync(metaPath) ? readJson(metaPath) : null;
	const template = meta ? `模板 v${meta.templateVersion}${meta.kind === "manual" ? " · 手册" : ""}` : "非模板";
	console.log(`${id.padEnd(28)} ${String(ghost.version).padEnd(8)} ${ghost.name}  ${color.dim(`${template}${ghost.node ? " · node" : ""}`)}`);
}
