/**
 * [kit · 由模板仓同步] 随包手册（ghost.json 的 manual）体检，与宿主 v0.1.173 的校验逐条对齐：
 * - manual.items 1–8 条，name 为小写字母/数字加单连字符（≤64），description 1–300 字符；
 * - 每个单元目录必须有 MANUAL.md；目录里只允许普通 .md 文件（不能有脚本、图片、符号链接）；
 * - 每个文件 ≤64KB、合法 UTF-8、没有二进制控制字符；路径不含反斜杠和控制字符；
 * - 文档里写的 ghost_manual({ ..., path: "..." }) 都指向真实存在的文件（避免给 Agent 死链接）；
 * - 没有工具的插件（只含手册）不能声明 command。
 * 返回 { problems, warnings }；调用方决定怎么打印和是否退出。
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const MANUAL_MAX_ITEMS = 8;
export const MANUAL_MAX_FILE_BYTES = 64 * 1024;
export const MANUAL_DESCRIPTION_MAX = 300;
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: 就是要检测二进制控制字符
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: 就是要检测路径里的控制字符
const PATH_BAD_RE = /[\u0000-\u001f\u007f\\]/;
const CALL_RE = /ghost_manual\(\s*\{[^}]*?path:\s*["'`]([^"'`]+)["'`]/g;

function listFiles(dir, base = "") {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const rel = base ? `${base}/${entry.name}` : entry.name;
		const full = join(dir, entry.name);
		if (lstatSync(full).isSymbolicLink()) return [{ rel, kind: "symlink", full }];
		if (entry.isDirectory()) return listFiles(full, rel);
		return [{ rel, kind: "file", full }];
	});
}

export function checkManual(root, ghost) {
	const problems = [];
	const warnings = [];
	const fail = (message) => problems.push(message);

	if (ghost.manual === undefined) {
		if (!ghost.tools?.length) fail("既没有 tools 也没有 manual：插件没有任何可被发现的内容");
		return { problems, warnings };
	}
	const items = ghost.manual?.items;
	if (!Array.isArray(items) || items.length === 0) {
		fail("manual.items 必须是非空数组");
		return { problems, warnings };
	}
	if (items.length > MANUAL_MAX_ITEMS) fail(`manual.items 最多 ${MANUAL_MAX_ITEMS} 条，现在有 ${items.length}`);
	if (!ghost.tools?.length && ghost.command) fail("只含手册的插件没有工具，不能声明 command");
	if (!ghost.entry) fail("必须声明 entry（占位 main.js 即可，宿主要求）");

	const names = new Set();
	const dirs = new Set();
	const known = new Set(); // 所有合法的 ghost_manual 逻辑路径
	const docs = []; // { logical, full }，用于检查文档里的引用
	for (const item of items) {
		const label = `manual 单元 ${JSON.stringify(item?.name)}`;
		if (typeof item?.name !== "string" || !NAME_RE.test(item.name) || item.name.length > 64)
			fail(`${label}：name 必须是小写字母/数字加单连字符，≤64 字符`);
		if (
			typeof item?.description !== "string" ||
			!item.description.trim() ||
			item.description.length > MANUAL_DESCRIPTION_MAX
		)
			fail(
				`${label}：description 必须是 1–${MANUAL_DESCRIPTION_MAX} 字符的非空字符串（现在 ${item?.description?.length ?? 0}）`,
			);
		if (names.has(String(item?.name).toLowerCase())) fail(`${label}：name 重复`);
		if (dirs.has(String(item?.dir).toLowerCase())) fail(`${label}：dir 重复`);
		names.add(String(item?.name).toLowerCase());
		dirs.add(String(item?.dir).toLowerCase());

		const dir = join(root, String(item?.dir ?? ""));
		if (typeof item?.dir !== "string" || item.dir.startsWith("/") || item.dir.split("/").includes("..")) {
			fail(`${label}：dir 必须是包内相对路径`);
			continue;
		}
		if (!existsSync(join(dir, "MANUAL.md"))) {
			fail(`${label}：缺少入口 ${item.dir}/MANUAL.md`);
			continue;
		}
		for (const file of listFiles(dir)) {
			const where = `${item.dir}/${file.rel}`;
			if (file.kind === "symlink") {
				fail(`${where}：不能是符号链接`);
				continue;
			}
			if (!file.rel.toLowerCase().endsWith(".md")) {
				fail(`${where}：手册里只允许 .md 文件（脚本请放进代码仓库，由手册指引 Agent 去用）`);
				continue;
			}
			if (PATH_BAD_RE.test(file.rel) || `${item.name}/${file.rel}`.length > 1024) {
				fail(`${where}：路径含反斜杠/控制字符或超过 1024 字符`);
				continue;
			}
			const bytes = readFileSync(file.full);
			if (bytes.byteLength > MANUAL_MAX_FILE_BYTES)
				fail(`${where}：${bytes.byteLength} 字节，超过 ${MANUAL_MAX_FILE_BYTES} 字节上限`);
			let text;
			try {
				text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
			} catch {
				fail(`${where}：不是合法 UTF-8`);
				continue;
			}
			if (CONTROL_RE.test(text)) fail(`${where}：含二进制控制字符`);
			if (text.startsWith("---")) warnings.push(`${where}：以 --- 开头，手册不写 frontmatter`);
			const logical = file.rel === "MANUAL.md" ? item.name : `${item.name}/${file.rel}`;
			known.add(logical);
			docs.push({ logical, text });
		}
	}

	// 文档里的 ghost_manual 路径必须存在
	for (const { logical, text } of docs) {
		for (const match of text.matchAll(CALL_RE)) {
			const target = match[1];
			if (!known.has(target)) fail(`${logical}：引用了不存在的手册路径 ${target}`);
		}
	}
	return { problems, warnings };
}
