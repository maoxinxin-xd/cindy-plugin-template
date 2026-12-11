/** 模板托管文件的枚举与比较（new / sync 共用）。 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", ".dev-data", ".git", "coverage"]);

export function walk(dir, base = dir) {
	return readdirSync(dir).flatMap((name) => {
		if (SKIP_DIRS.has(name) || name === ".DS_Store") return [];
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path, base) : [relative(base, path).split("\\").join("/")];
	});
}

/** 把 "src/kit/**" 这类简单 glob 转成正则（只支持 ** 和 *）。 */
export function globToRegExp(glob) {
	const source = glob
		.split("**")
		.map((part) => part.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*"))
		.join(".*");
	return new RegExp(`^${source}$`);
}

export function managedFiles(templateDir, manifest) {
	const patterns = manifest.managed.map(globToRegExp);
	return walk(templateDir).filter((file) => patterns.some((pattern) => pattern.test(file)));
}

export const BLOCK_BEGIN = /<!-- cindy-template:begin[^>]*-->/;
export const BLOCK_END = "<!-- cindy-template:end -->";

/** 取出 AGENTS.md 托管段（含首尾标记）。 */
export function extractBlock(text) {
	const begin = text.search(BLOCK_BEGIN);
	const end = text.indexOf(BLOCK_END);
	if (begin < 0 || end < begin) return null;
	return text.slice(begin, end + BLOCK_END.length);
}

export const read = (path) => readFileSync(path, "utf8");
