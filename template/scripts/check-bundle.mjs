#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
/**
 * [kit · 由模板仓同步] 安装包体检（build 最后一步自动执行）：
 * - ghost.json 引用的文件都在包里；
 * - main.js 是自包含脚本：没有 import / require，没有 Node API；
 * - node/worker.cjs 只 require Node 内置模块（第三方依赖必须打进单文件）；
 * - 界面零外链：HTML/CSS/JS 里没有 http(s) 资源、没有内联 <script>；
 * - 随包手册（manual）符合宿主校验：只有 .md、≤64KB、引用不悬空；
 * - 包里没有 node_modules、source map、.env。
 */
import { builtinModules } from "node:module";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkManual } from "./lib/manual.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = resolve(root, process.argv[2] ?? "dist/package");
const problems = [];
const fail = (message) => problems.push(message);

const walk = (dir) =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});

if (!existsSync(join(pkgDir, "ghost.json"))) {
	console.error(`✗ ${pkgDir} 里没有 ghost.json，先运行 pnpm build`);
	process.exit(1);
}
const ghost = JSON.parse(readFileSync(join(pkgDir, "ghost.json"), "utf8"));
const files = walk(pkgDir);
const rel = (path) => relative(pkgDir, path).split("\\").join("/");

// 1. 引用完整
const referenced = [
	ghost.entry ?? "main.js",
	ghost.mainView?.html,
	ghost.panel?.html,
	ghost.taskView?.html,
	ghost.settingsHtml,
	ghost.icon && !/^[a-z-]+$/.test(ghost.icon) ? ghost.icon : undefined,
	...Object.values(ghost.locales ?? {}),
	...(ghost.node?.args ?? []).filter((arg) => /\.(c?js|mjs)$/.test(arg)),
].filter(Boolean);
for (const file of referenced) if (!existsSync(join(pkgDir, file))) fail(`ghost.json 引用的 ${file} 不在包里`);

// 2. 禁止项
for (const file of files) {
	const name = rel(file);
	if (/(^|\/)node_modules\//.test(name)) fail(`包里不能有 node_modules：${name}`);
	if (name.endsWith(".map")) fail(`包里不该带 source map：${name}`);
	if (/(^|\/)\.env/.test(name)) fail(`包里不能有环境变量文件：${name}`);
}

// 3. main.js 自包含
const mainPath = join(pkgDir, ghost.entry ?? "main.js");
if (existsSync(mainPath)) {
	const main = readFileSync(mainPath, "utf8");
	if (/\brequire\s*\(\s*["'`]/.test(main)) fail("main.js 含 require()：依赖没有打进单文件");
	if (/(^|[;\s])import\s*[\w{*"']|\bimport\s*\(\s*["'`]/.test(main)) fail("main.js 含 import：必须是 IIFE 自包含脚本");
	if (/["'`]node:[a-z]/.test(main)) fail("main.js 引用了 node: 内置模块：沙箱里没有 Node API");
}

// 4. worker 只用内置模块
const builtins = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`)]);
for (const file of files.filter((path) => rel(path).startsWith("node/") && /\.(c?js|mjs)$/.test(path))) {
	const code = readFileSync(file, "utf8");
	for (const match of code.matchAll(/\brequire\(\s*["'`]([^"'`]+)["'`]\s*\)|\bfrom\s*["'`]([^"'`]+)["'`]/g)) {
		const spec = match[1] ?? match[2];
		if (spec.startsWith(".") || builtins.has(spec)) continue;
		fail(`${rel(file)} 依赖外部包 ${spec}：改为打进单文件（tsdown deps.alwaysBundle）`);
	}
}

// 5. 界面零外链
const external =
	/(?:src|href)\s*=\s*["']?(?:https?:)?\/\/|url\(\s*["']?(?:https?:)?\/\/|@import\s+(?:url\()?["']?https?:/i;
for (const file of files.filter(
	(path) => [".html", ".css", ".js"].includes(extname(path)) && rel(path) !== "main.js",
)) {
	if (rel(file).startsWith("node/")) continue;
	const code = readFileSync(file, "utf8");
	if (external.test(code)) fail(`${rel(file)} 引用了外部资源（字体/图标/脚本必须随包）`);
	if (extname(file) === ".html" && /<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(code))
		fail(`${rel(file)} 有内联 <script>：宿主 CSP 会拦截`);
}

// 6. 随包手册
const manualResult = checkManual(pkgDir, ghost);
for (const problem of manualResult.problems) fail(problem);
for (const warning of manualResult.warnings) console.warn(`! ${warning}`);

if (problems.length) {
	console.error(`✗ 安装包体检未通过（${problems.length}）：`);
	for (const problem of problems) console.error(`  - ${problem}`);
	process.exit(1);
}
const size = files.reduce((sum, file) => sum + statSync(file).size, 0);
console.log(`✓ 安装包体检通过：${files.length} 个文件，${(size / 1024).toFixed(0)} KB`);
