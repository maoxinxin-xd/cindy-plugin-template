#!/usr/bin/env node
/** [kit · 由模板仓同步] 源码目录的体检：pnpm check。通过后再 pnpm build。 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkManual } from "./lib/manual.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ghost = JSON.parse(readFileSync(resolve(root, "ghost.json"), "utf8"));
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const { problems, warnings } = checkManual(root, ghost);

if (ghost.version !== pkg.version) problems.push(`版本不一致：ghost.json ${ghost.version} ≠ package.json ${pkg.version}（用 pnpm bump 同步）`);
if (ghost.entry && !existsSync(resolve(root, ghost.entry))) problems.push(`entry ${ghost.entry} 不存在`);
for (const path of Object.values(ghost.locales ?? {})) if (!existsSync(resolve(root, path))) problems.push(`locales 文件 ${path} 不存在`);
if (ghost.locales && !ghost.locales.en) problems.push("声明了 locales 就必须有 en");
if (!ghost.whenToUse) problems.push("缺少 whenToUse：没有工具的插件只能靠它被召回，要写清楚触发场景");
// 宿主对 description / whenToUse 的上限是 300 字符（本地化文件里的同名字段也一样），超了会整包拒装
const SUMMARY_MAX = 300;
const summaries = [["ghost.json", ghost]];
for (const [locale, path] of Object.entries(ghost.locales ?? {})) {
	if (!existsSync(resolve(root, path))) continue;
	try {
		summaries.push([path, JSON.parse(readFileSync(resolve(root, path), "utf8"))]);
	} catch {
		problems.push(`${path}（${locale}）不是合法 JSON`);
	}
}
for (const [file, data] of summaries)
	for (const field of ["description", "whenToUse"])
		if (typeof data[field] === "string" && data[field].length > SUMMARY_MAX)
			problems.push(`${file} 的 ${field} 有 ${data[field].length} 字符，超过上限 ${SUMMARY_MAX}`);
if (ghost.entry && existsSync(resolve(root, ghost.entry))) {
	const main = readFileSync(resolve(root, ghost.entry), "utf8");
	if (/^\s*(const|let|var)\s+cindy\b/m.test(main))
		problems.push(`${ghost.entry} 顶层声明了 cindy：与宿主注入的全局冲突，脚本会加载失败（用 IIFE 包起来，换个变量名）`);
	if (/\brequire\s*\(|\bimport\s*[\w{*"']/.test(main)) problems.push(`${ghost.entry} 含 require/import：必须是自包含脚本`);
}

for (const warning of warnings) console.warn(`! ${warning}`);
if (problems.length) {
	console.error(`✗ 体检未通过（${problems.length}）：`);
	for (const problem of problems) console.error(`  - ${problem}`);
	process.exit(1);
}
console.log(`✓ 体检通过：${ghost.manual.items.length} 个手册单元`);
