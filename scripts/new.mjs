#!/usr/bin/env node
/**
 * 新建插件：pnpm new <id> [选项]
 *
 *   --name "中文名"          插件名（默认 = id）
 *   --name-en "English"      英文名（默认 = 由 id 推导）
 *   --desc "一句话说明"       描述（默认 "<中文名>插件"）
 *   --desc-en "..."          英文描述
 *   --command <cmd>          斜杠指令（默认 = id）
 *   --node                   启用随包 Node worker（本机能力）
 *   --manual                 只含随包手册的轻量插件（无界面、无工具、无 Node、无依赖）
 *   --no-install             不执行 pnpm install
 *   --no-git                 不初始化 git
 *   --gh                     用 gh 在 $GITHUB_OWNER 下创建私有仓库并推送（对外操作，需显式传入）
 */
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { color, loadEnv, MANUAL_TEMPLATE_DIR, parseArgs, readJson, ROOT, TEMPLATE_DIR } from "./lib/env.mjs";
import { walk } from "./lib/managed.mjs";

const ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/; // 与 Cindy packages/plugin-protocol/src/manifest.ts 的 GHOST_ID_RE 一致
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;
const TEXT_EXT = /\.(json|md|ts|tsx|mjs|js|css|html|yaml|yml|txt)$|(^|\/)\.gitignore$/;

const args = parseArgs(process.argv.slice(2));
const env = loadEnv();
const id = args._[0];

if (!id || args.help) {
	console.log(readFileSync(new URL(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*?/, "").replace(/^ \* ?/gm, ""));
	process.exit(id ? 0 : 1);
}
if (!ID_RE.test(id) || WINDOWS_RESERVED.test(id)) {
	console.error(color.bad(`✗ id "${id}" 不合法：1–32 位小写字母/数字/连字符，不能以连字符开头`));
	process.exit(1);
}

const manual = Boolean(args.manual);
if (manual && args.node) {
	console.error(color.bad("✗ --manual 与 --node 不能同时使用：只含手册的插件没有 Node"));
	process.exit(1);
}
const SOURCE_DIR = manual ? MANUAL_TEMPLATE_DIR : TEMPLATE_DIR;
const target = join(env.APPS_DIR, id);
if (existsSync(target)) {
	console.error(color.bad(`✗ ${relative(ROOT, target)} 已存在`));
	process.exit(1);
}

const titleCase = id.replace(/(^|-)([a-z0-9])/g, (_, dash, char) => `${dash ? " " : ""}${char.toUpperCase()}`);
const name = typeof args.name === "string" ? args.name : id;
const nameEn = typeof args["name-en"] === "string" ? args["name-en"] : /[^\x00-\x7f]/.test(name) ? titleCase : name;
const desc = typeof args.desc === "string" ? args.desc : name.endsWith("插件") ? name : `${name}插件`;
const descEn = typeof args["desc-en"] === "string" ? args["desc-en"] : `${nameEn} plugin for Cindy.`;
const command = typeof args.command === "string" ? args.command : id;
if (command.length > 32 || /[\s/]/.test(command)) {
	console.error(color.bad("✗ command 必须是 1–32 字符、不含空白与 /"));
	process.exit(1);
}

const outerPkg = readJson(join(ROOT, "package.json"));
const replacements = {
	__PLUGIN_ID__: id,
	__PLUGIN_NAME_EN__: nameEn,
	__PLUGIN_NAME__: name,
	__PLUGIN_DESCRIPTION_EN__: descEn,
	__PLUGIN_DESCRIPTION__: desc,
	__PLUGIN_COMMAND__: command,
	__MIN_CINDY_VERSION__: env.MIN_CINDY_VERSION || "0.1.172",
	__TEMPLATE_VERSION__: outerPkg.version,
	__CREATED_AT__: new Date().toISOString().slice(0, 10),
};
const jsonSafe = (value) => JSON.stringify(value).slice(1, -1);

// 1. 复制模板
mkdirSync(env.APPS_DIR, { recursive: true });
cpSync(SOURCE_DIR, target, {
	recursive: true,
	filter: (source) =>
		!relative(SOURCE_DIR, source)
			.split(/[\\/]/)
			.some((part) => ["node_modules", "dist", ".dev-data", ".git", ".DS_Store"].includes(part)),
});

// 2. 替换占位符（JSON 里按 JSON 字符串转义）
for (const file of walk(target)) {
	if (!TEXT_EXT.test(file)) continue;
	const path = join(target, file);
	let text = readFileSync(path, "utf8");
	if (!text.includes("__")) continue;
	for (const [key, value] of Object.entries(replacements))
		text = text.split(key).join(file.endsWith(".json") ? jsonSafe(value) : value);
	writeFileSync(path, text);
}

// 3. 可选：Node worker
if (args.node) {
	const ghostPath = join(target, "ghost.json");
	const ghost = readJson(ghostPath);
	const ordered = {};
	for (const [key, value] of Object.entries(ghost)) {
		ordered[key] = value;
		if (key === "confirm") ordered.node = { entry: "node/worker.cjs", protocol: "json-rpc-stdio" };
	}
	ordered.node ??= { entry: "node/worker.cjs", protocol: "json-rpc-stdio" };
	writeFileSync(ghostPath, `${JSON.stringify(ordered, null, "\t")}\n`);
}

console.log(
	color.ok(`✓ 已创建 ${relative(ROOT, target)}`) +
		color.dim(`（模板 v${outerPkg.version}${manual ? "，只含手册" : args.node ? "，含 Node worker" : ""}）`),
);

const run = (cmd, cmdArgs, options = {}) => spawnSync(cmd, cmdArgs, { cwd: target, stdio: "inherit", ...options });
const has = (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0;

// 4. 安装依赖并格式化
if (args.install !== false && !manual) {
	if (!has("pnpm")) console.warn(color.warn("! 没找到 pnpm，跳过安装（corepack enable 后重试）"));
	else if (run("pnpm", ["install"]).status === 0) run("pnpm", ["exec", "biome", "format", "--write", "ghost.json"], { stdio: "ignore" });
	else console.warn(color.warn("! pnpm install 失败，稍后在插件目录手动执行"));
}

// 5. git
if (args.git !== false && has("git")) {
	run("git", ["init", "-q", "-b", "main"]);
	run("git", ["add", "-A"]);
	const commit = run("git", ["commit", "-q", "-m", `chore: 从 cindy 插件模板 v${outerPkg.version} 创建`], { stdio: "ignore" });
	if (commit.status !== 0) console.warn(color.warn("! git 初次提交失败（可能没配置 user.name / user.email），文件已暂存"));
}

// 6. GitHub（显式 --gh 才执行）
if (args.gh) {
	const owner = env.GITHUB_OWNER;
	if (!owner) console.warn(color.warn("! .env 没有 GITHUB_OWNER，跳过创建远程仓库"));
	else {
		try {
			execFileSync("gh", ["repo", "create", `${owner}/${id}`, "--private", "--source", ".", "--push"], { cwd: target, stdio: "inherit" });
		} catch {
			console.warn(color.warn("! gh repo create 失败：检查 gh auth status 与账号权限"));
		}
	}
}

console.log(
	manual
		? `
下一步：
  cd ${relative(process.cwd(), target) || "."}
  在 manual/ 下写手册（只能放 .md，单文件 ≤64KB），并在 ghost.json 的 manual.items 里登记
  pnpm check     # 手册规则 / 版本 / entry 体检
  pnpm build     # 产出 dist/package，交给 ghost_forge_install / ghost_forge_pack
`
		: `
下一步：
  cd ${relative(process.cwd(), target) || "."}
  pnpm dev       # 浏览器联调
  pnpm check     # 类型 / lint / 设计规范 / 测试
  pnpm build     # 产出 dist/package，交给 ghost_forge_install / ghost_forge_pack
`,
);
