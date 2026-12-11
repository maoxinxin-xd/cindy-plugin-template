#!/usr/bin/env node
/**
 * [kit · 由模板仓同步] UI 设计规范的机器检查（pnpm check 的一部分）。规则来自 docs/design.md。
 * 单行豁免：在同一行或上一行写 `design-allow: <规则名> <原因>`。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webview = resolve(root, "src/webview");
const TOKEN_FILE = "src/webview/styles/cindy.css";

const rules = [
	{
		id: "raw-color",
		test: /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\(/,
		skip: (file) => file === TOKEN_FILE,
		message: "不要写死颜色，用 cindy.css 的语义色（bg-card / text-fg-2 / border-line …）",
	},
	{
		id: "tailwind-arbitrary-color",
		test: /\b(?:bg|text|border|ring|fill|stroke|outline|shadow|from|to|via)-\[(?:#|rgb|hsl|oklch|color:)/,
		message: "不要用 Tailwind 任意值颜色，用语义色",
	},
	{
		id: "scale-up",
		test: /\b(?:hover|active|focus|group-hover):scale-|\bscale-1(?:0[5-9]|[1-9]\d)\b|\bscale:\s*1\.\d*[1-9]|while(?:Hover|Tap|Focus)=\{\{[^}]*scale/,
		message: "禁用放大动效：反馈只用透明度、底色、位移",
	},
	{
		id: "preset-shadow",
		test: /\bshadow-(?:sm|md|lg|xl|2xl|inner)\b|box-shadow\s*:/,
		skip: (file) => file === TOKEN_FILE,
		message: "页面内不用投影；浮层只用 shadow-float",
	},
	{
		id: "native-dialog",
		test: /\b(?:window\.)?(?:alert|confirm|prompt)\(\s*["'`]/,
		message: "不要用原生 alert/confirm，用 toast() 或 confirm()（components/ui）",
	},
	{
		id: "navigator-language",
		test: /navigator\.languages?\b/,
		message: "语言跟随宿主：用 i18n.ts 的 reloadLocale()（读 /app-context），不要读浏览器语言",
	},
	{
		id: "external-resource",
		test: /["'`(]https?:\/\/(?!www\.w3\.org\/)[^"'`)\s]+\.(?:css|js|woff2?|ttf|otf|png|jpe?g|gif|svg|webp)\b|fonts\.(?:googleapis|gstatic)\.com|cdn\.jsdelivr|unpkg\.com/,
		message: "零外链：字体、图标、图片都要随包",
	},
	{
		id: "raw-duration",
		test: /\b(?:duration|delay)-\d+\b|\btransition:\s*[^;]*\d+m?s|\bduration:\s*0?\.\d+/,
		skip: (file) => file === TOKEN_FILE || file.endsWith("lib/motion.ts"),
		message: "时长用 motion.ts 的 token（transition.base / transition.fast），或 CSS 变量 --motion-*",
	},
	{
		id: "inline-banner",
		test: /role=["']alert["']/,
		skip: (file) => file.endsWith("components/ui/toast.tsx"),
		message: "不要在布局里插入提示条：用 toast() 统一提示，保持页面结构不变",
	},
];

const walk = (dir) =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return walk(path);
		return /\.(tsx?|css|html)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
	});

const problems = [];
for (const path of walk(webview)) {
	const file = relative(root, path).split("\\").join("/");
	const lines = readFileSync(path, "utf8").split("\n");
	lines.forEach((line, index) => {
		const trimmed = line.trim();
		if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
		for (const rule of rules) {
			if (rule.skip?.(file) || !rule.test.test(line)) continue;
			const allow = `design-allow: ${rule.id}`;
			if (line.includes(allow) || lines[index - 1]?.includes(allow)) continue;
			problems.push(`${file}:${index + 1}  [${rule.id}] ${rule.message}\n      ${trimmed.slice(0, 120)}`);
		}
	});
}

if (problems.length) {
	console.error(`✗ 设计规范检查未通过（${problems.length}）：\n`);
	for (const problem of problems) console.error(`  ${problem}`);
	console.error("\n  规范见 docs/design.md；确需例外，在该行写 `// design-allow: <规则名> <原因>`。");
	process.exit(1);
}
console.log("✓ 设计规范检查通过");
