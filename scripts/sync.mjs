#!/usr/bin/env node
/**
 * 把模板的托管部分同步进已有插件：pnpm sync [id ...] [--write]
 *
 * 默认只预览（列出会改哪些文件）；加 --write 才写入。只动 .cindy-template.json 列出的托管文件、
 * AGENTS.md 的托管段，以及 package.json 的 scripts / 依赖版本（插件自己加的依赖和脚本保留）。
 * 业务代码（contract / host / node / features / i18n / ghost.json）永远不碰。
 * 写入前要求插件仓工作区干净，方便用 git diff 审阅、git checkout 回退。
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { color, loadEnv, MANUAL_TEMPLATE_DIR, parseArgs, readJson, ROOT, TEMPLATE_DIR } from "./lib/env.mjs";
import { extractBlock, managedFiles, read } from "./lib/managed.mjs";

const args = parseArgs(process.argv.slice(2));
const env = loadEnv();
const write = Boolean(args.write);
const templateVersion = readJson(join(ROOT, "package.json")).version;
/** 按插件的 kind 选模板：默认 app（template/），manual 用 template-manual/。 */
const sources = {};
const sourceFor = (kind) => {
	const dir = kind === "manual" ? MANUAL_TEMPLATE_DIR : TEMPLATE_DIR;
	sources[kind] ??= { dir, manifest: readJson(join(dir, ".cindy-template.json")), pkg: readJson(join(dir, "package.json")) };
	return sources[kind];
};

const ids = args._.length
	? args._
	: existsSync(env.APPS_DIR)
		? readdirSync(env.APPS_DIR).filter((name) => existsSync(join(env.APPS_DIR, name, ".cindy-template.json")))
		: [];
if (!ids.length) {
	console.log("apps/ 下没有由模板创建的插件。");
	process.exit(0);
}

let failed = false;
for (const id of ids) {
	const app = join(env.APPS_DIR, id);
	if (!existsSync(join(app, ".cindy-template.json"))) {
		console.error(color.bad(`✗ ${id}：不是模板创建的插件（缺 .cindy-template.json）`));
		failed = true;
		continue;
	}
	const kind = readJson(join(app, ".cindy-template.json")).kind ?? "app";
	const { dir: TEMPLATE_DIR_OF_APP, manifest: templateManifest, pkg: templatePkg } = sourceFor(kind);
	const changes = [];

	for (const file of managedFiles(TEMPLATE_DIR_OF_APP, templateManifest)) {
		const next = read(join(TEMPLATE_DIR_OF_APP, file));
		const path = join(app, file);
		const current = existsSync(path) ? read(path) : null;
		if (current !== next) changes.push({ file, kind: current === null ? "新增" : "更新", apply: () => writeText(path, next) });
	}

	for (const file of templateManifest.managedBlocks ?? []) {
		const block = extractBlock(read(join(TEMPLATE_DIR_OF_APP, file)));
		const path = join(app, file);
		const text = existsSync(path) ? read(path) : "";
		const current = extractBlock(text);
		if (!block || current === block) continue;
		const next = current ? text.replace(current, block) : `${text.trimEnd()}\n\n${block}\n`;
		changes.push({ file: `${file}（托管段）`, kind: current ? "更新" : "追加", apply: () => writeText(path, next) });
	}

	const pkgPath = join(app, "package.json");
	const pkg = readJson(pkgPath);
	const merged = structuredClone(pkg);
	for (const field of templateManifest.managedPackageFields ?? [])
		merged[field] = { ...(pkg[field] ?? {}), ...(templatePkg[field] ?? {}) };
	if (JSON.stringify(merged) !== JSON.stringify(pkg))
		changes.push({ file: "package.json（脚本 / 依赖版本）", kind: "更新", apply: () => writeText(pkgPath, `${JSON.stringify(merged, null, "\t")}\n`) });

	const metaPath = join(app, ".cindy-template.json");
	const meta = readJson(metaPath);
	const nextMeta = { ...templateManifest, templateVersion, createdAt: meta.createdAt, syncedAt: new Date().toISOString().slice(0, 10) };

	if (!changes.length) {
		console.log(`${color.ok("✓")} ${id}：已是模板 v${templateVersion}`);
		continue;
	}
	console.log(`${color.warn("•")} ${id}：v${meta.templateVersion} → v${templateVersion}，${changes.length} 处变化`);
	for (const change of changes) console.log(`    ${change.kind}  ${change.file}`);

	if (!write) continue;
	const status = spawnSync("git", ["status", "--porcelain"], { cwd: app, encoding: "utf8" });
	if (status.status === 0 && status.stdout.trim()) {
		console.error(color.bad(`    ✗ ${id} 工作区有未提交改动，先提交或暂存后再同步`));
		failed = true;
		continue;
	}
	for (const change of changes) change.apply();
	writeText(metaPath, `${JSON.stringify(nextMeta, null, "\t")}\n`);
	// JSON.stringify 的排版与 Biome 不同：用插件自己的 Biome 统一格式，避免同步后 pnpm check 报格式错误
	const biome = join(app, "node_modules/.bin", process.platform === "win32" ? "biome.cmd" : "biome");
	if (existsSync(biome)) spawnSync(biome, ["format", "--write", ".cindy-template.json", "package.json"], { cwd: app });
	console.log(color.ok(`    ✓ 已写入。到 ${id} 里运行 pnpm install && pnpm check，然后用 git diff 审阅`));
}

if (!write && ids.length) console.log(color.dim("\n（预览模式；加 --write 写入）"));
process.exit(failed ? 1 : 0);

function writeText(path, text) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}
