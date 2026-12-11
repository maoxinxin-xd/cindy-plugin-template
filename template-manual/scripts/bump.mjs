#!/usr/bin/env node
/** [kit · 由模板仓同步] 同步升版：pnpm bump [patch|minor|major|x.y.z]，同时改 package.json 与 ghost.json。 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const files = ["package.json", "ghost.json"].map((name) => resolve(root, name));
const current = JSON.parse(readFileSync(files[0], "utf8")).version;
const arg = process.argv[2] ?? "patch";

let next = arg;
if (["patch", "minor", "major"].includes(arg)) {
	const [major, minor, patch] = current.split(".").map(Number);
	next =
		arg === "major"
			? `${major + 1}.0.0`
			: arg === "minor"
				? `${major}.${minor + 1}.0`
				: `${major}.${minor}.${patch + 1}`;
}
if (!/^\d+\.\d+\.\d+$/.test(next)) {
	console.error(`✗ 版本号 ${next} 不合法，用 patch / minor / major 或 x.y.z`);
	process.exit(1);
}

for (const file of files) {
	const text = readFileSync(file, "utf8");
	writeFileSync(file, text.replace(/("version"\s*:\s*")[^"]+(")/, `$1${next}$2`));
}
console.log(`✓ ${current} → ${next}（记得在 ghost.json 的 releaseNotes 写本次更新说明）`);
