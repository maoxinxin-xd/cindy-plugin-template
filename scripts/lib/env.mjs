/** 读取外层仓的 .env（没有就用 .env.example 的默认值），零依赖。 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const TEMPLATE_DIR = resolve(ROOT, "template");
export const MANUAL_TEMPLATE_DIR = resolve(ROOT, "template-manual");

function parse(file) {
	if (!existsSync(file)) return {};
	const out = {};
	for (const raw of readFileSync(file, "utf8").split("\n")) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const index = line.indexOf("=");
		if (index < 0) continue;
		let value = line.slice(index + 1).trim();
		if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
		out[line.slice(0, index).trim()] = value;
	}
	return out;
}

const expand = (value) => value.replace(/^~(?=$|\/)/, homedir()).replace(/\$\{?HOME\}?/g, homedir());

/** 优先级：进程环境变量 > .env > .env.example */
export function loadEnv() {
	const merged = { ...parse(resolve(ROOT, ".env.example")), ...parse(resolve(ROOT, ".env")) };
	for (const key of Object.keys(merged)) if (process.env[key] !== undefined) merged[key] = process.env[key];
	const env = Object.fromEntries(Object.entries(merged).map(([key, value]) => [key, expand(value)]));
	const appsDir = env.APPS_DIR || "apps";
	env.APPS_DIR = isAbsolute(appsDir) ? appsDir : resolve(ROOT, appsDir);
	env.CINDY_PLUGIN_SOURCE_PATHS_LIST = (env.CINDY_PLUGIN_SOURCE_PATHS || "")
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
	return env;
}

export function readJson(path) {
	return JSON.parse(readFileSync(path, "utf8"));
}

export const color = {
	ok: (text) => `\x1b[32m${text}\x1b[0m`,
	warn: (text) => `\x1b[33m${text}\x1b[0m`,
	bad: (text) => `\x1b[31m${text}\x1b[0m`,
	dim: (text) => `\x1b[2m${text}\x1b[0m`,
};

/** 极简参数解析：--key value / --flag / --no-flag / 位置参数 */
export function parseArgs(argv) {
	const args = { _: [] };
	for (let index = 0; index < argv.length; index += 1) {
		const item = argv[index];
		if (!item.startsWith("--")) {
			args._.push(item);
			continue;
		}
		const [key, inline] = item.slice(2).split("=", 2);
		if (key.startsWith("no-")) args[key.slice(3)] = false;
		else if (inline !== undefined) args[key] = inline;
		else if (argv[index + 1] && !argv[index + 1].startsWith("--")) args[key] = argv[++index];
		else args[key] = true;
	}
	return args;
}
