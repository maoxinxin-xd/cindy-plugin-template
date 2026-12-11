#!/usr/bin/env node
/**
 * [kit · 由模板仓同步] 生成可交给 Cindy Forge 的安装目录 dist/package：
 *   ghost.json + main.js + manual/ + locales/ + assets/
 * 之后让 Agent 用 ghost_forge_pack / ghost_forge_install，source 指向 dist/package。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "dist/package");

const check = spawnSync(process.execPath, [resolve(root, "scripts/check-manual.mjs")], { stdio: "inherit" });
if (check.status !== 0) process.exit(check.status ?? 1);

const ghost = JSON.parse(readFileSync(resolve(root, "ghost.json"), "utf8"));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const entry of ["ghost.json", ghost.entry ?? "main.js", "manual", "locales", "assets"]) {
	const from = resolve(root, entry);
	if (existsSync(from)) cpSync(from, resolve(out, entry), { recursive: true, filter: (path) => !path.endsWith(".gitkeep") });
}
console.log(`\n✓ ${ghost.name} ${ghost.version} → ${out}`);
console.log("  下一步：让 Agent 调用 ghost_forge_install（当前 Cindy）或 ghost_forge_pack（产出 .cindy），source 指向上面目录。");
