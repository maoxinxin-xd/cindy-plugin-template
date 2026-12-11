#!/usr/bin/env node
/**
 * [kit · 由模板仓同步] 生成可交给 Cindy Forge 的独立安装目录 dist/package：
 *   ghost.json + main.js (+ node/worker.cjs) + webview/ + locales/ + assets/ (+ manual/)
 * 之后用 ghost_forge_pack / ghost_forge_install 指向 dist/package。
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "dist/package");
const bin = (name) => resolve(root, "node_modules/.bin", process.platform === "win32" ? `${name}.cmd` : name);
const run = (name, args) => execFileSync(bin(name), args, { cwd: root, stdio: "inherit" });
const readJson = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));

const ghost = readJson("ghost.json");
const pkg = readJson("package.json");
if (ghost.version !== pkg.version) {
	console.error(`✗ 版本不一致：ghost.json ${ghost.version} ≠ package.json ${pkg.version}（用 pnpm bump 同步）`);
	process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

console.log("▸ 界面（vite）");
run("vite", ["build", "--logLevel", "warn"]);
console.log("▸ 后台（tsdown）");
run("tsdown", ["--log-level", "warn"]);

for (const entry of ["ghost.json", "locales", "assets", "manual", "skills"]) {
	const from = resolve(root, entry);
	if (existsSync(from)) cpSync(from, resolve(out, entry), { recursive: true });
}

execFileSync(process.execPath, [resolve(root, "scripts/check-bundle.mjs")], { cwd: root, stdio: "inherit" });

console.log(`\n✓ ${ghost.name} ${ghost.version} → ${out}`);
console.log(
	"  下一步：让 Agent 调用 ghost_forge_install（当前 Cindy）或 ghost_forge_pack（产出 .cindy），source 指向上面目录。",
);
