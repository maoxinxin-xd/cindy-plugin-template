#!/usr/bin/env bash
# 用宿主版本的 Cindy 源码检查插件 ghost.json 的兼容性（只读）。
#
# 用法：host-compat.sh [插件目录] [--full] [--ref <tag>]
#   - 顶层字段是否都在该版本的作者 schema（packages/plugin-protocol/author/v*/ghost.schema.json）里
#   - $schema 指向的作者 schema 版本是否存在、是否为最新
#   - minCindyVersion 是否 ≤ 宿主版本（否则装不上）
#   - node.protocol / node.lifecycle 是否在该版本允许的枚举里
#   - schemaVersion 是否为 3、id 是否符合 GHOST_ID_RE
#   --full：再用该版本宿主自己的 validateGhostManifest 做字段级完整校验
#           （从源码导出 packages/plugin-protocol/src，用插件的 vitest 运行，需要已 pnpm install）。
# 最终仍以 Forge 为准：交付前让 Agent 调 ghost_forge_pack（只打包不安装）。
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

take_ref_arg "$@"
set -- "${ARGS[@]+"${ARGS[@]}"}"
full=0; rest=()
for arg in "$@"; do
	case "$arg" in
		--full) full=1 ;;
		-h | --help) show_help; exit 0 ;;
		*) rest+=("$arg") ;;
	esac
done
dir="${rest[0]:-$PWD}"
[ -f "$dir/ghost.json" ] || die "$dir 里没有 ghost.json"
dir="$(cd "$dir" && pwd)"
require_src
resolve_ref "$REF_ARG"
G() { git -C "$CINDY_SRC" "$@"; }
note_ref

author_dir="packages/plugin-protocol/author"
latest="$(G ls-tree --name-only "$SRC_REF" "$author_dir/" | sed "s#^$author_dir/##" | grep -E '^v[0-9]' | sort -t. -k1,1V -k2,2n -k3,3n | tail -1)"
[ -n "$latest" ] || die "在 $SRC_REF 找不到 $author_dir"
schema="$(G show "$SRC_REF:$author_dir/$latest/ghost.schema.json")"
manifest_src="$(G show "$SRC_REF:packages/plugin-protocol/src/manifest.ts")"

SCHEMA="$schema" MANIFEST_SRC="$manifest_src" LATEST="$latest" HOST="$HOST_VERSION" REF="$SRC_REF" \
	node - "$dir/ghost.json" <<'NODE'
const fs = require("node:fs");
const ghost = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const schema = JSON.parse(process.env.SCHEMA);
const src = process.env.MANIFEST_SRC;
const props = new Set(Object.keys(schema.properties ?? {}));
let bad = 0, warnings = 0;
const ok = (m) => console.log(`\x1b[32m✓\x1b[0m ${m}`);
const warn = (m) => { warnings++; console.log(`\x1b[33m!\x1b[0m ${m}`); };
const fail = (m) => { bad++; console.log(`\x1b[31m✗\x1b[0m ${m}`); };
const cmp = (a, b) => {
	const pa = String(a).split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
	const pb = String(b).split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
	for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
	return 0;
};
const enumOf = (name) => {
	const m = src.match(new RegExp(`${name}\\s*=\\s*\\[([^\\]]*)\\]`));
	return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : null;
};

console.log(`插件 ${ghost.id}@${ghost.version}  ·  对照 ${process.env.REF}，作者 schema ${process.env.LATEST}`);
ghost.schemaVersion === 3 ? ok("schemaVersion 3") : fail(`schemaVersion 应为 3（当前 ${ghost.schemaVersion}）`);
/^[a-z0-9][a-z0-9-]{0,31}$/.test(ghost.id ?? "") ? ok(`id ${ghost.id}`) : fail("id 必须是 1–32 位小写字母/数字/连字符");
const unknown = Object.keys(ghost).filter((k) => k !== "$schema" && !props.has(k));
unknown.length ? fail(`该版本 schema 不认识的顶层字段：${unknown.join(", ")}`) : ok(`顶层字段都被 ${process.env.LATEST} schema 收录（${Object.keys(ghost).length - 1} 个）`);
if ("slots" in ghost) fail("schemaVersion 3 不再支持 slots，直接声明能力字段");
const schemaUrl = ghost.$schema ?? "";
const used = schemaUrl.match(/author\/(v[\d.]+)\//)?.[1];
if (!used) warn("没有 $schema，编辑器无法校验");
else if (used !== process.env.LATEST) warn(`$schema 用的是 ${used}，该宿主最新为 ${process.env.LATEST}（新字段需要升级 $schema）`);
else ok(`$schema ${used}`);
const host = process.env.HOST;
if (!ghost.minCindyVersion) warn("没有 minCindyVersion：旧宿主可能装上后才发现能力缺失");
else if (host && cmp(ghost.minCindyVersion, host) > 0) fail(`minCindyVersion ${ghost.minCindyVersion} 高于宿主 ${host}，装不上`);
else ok(`minCindyVersion ${ghost.minCindyVersion}${host ? ` ≤ 宿主 ${host}` : ""}`);
if (ghost.node) {
	const protocols = enumOf("GHOST_NODE_PROTOCOLS"), lifecycles = enumOf("GHOST_NODE_LIFECYCLES");
	if (protocols && !protocols.includes(ghost.node.protocol)) fail(`node.protocol 必须是 ${protocols.join(" / ")}`);
	else ok(`node.protocol ${ghost.node.protocol}`);
	if (ghost.node.lifecycle && lifecycles && !lifecycles.includes(ghost.node.lifecycle)) fail(`node.lifecycle 必须是 ${lifecycles.join(" / ")}`);
	if (!/\.c?js$/.test(ghost.node.entry ?? "")) fail("node.entry 必须是 .js / .cjs");
}
if (ghost.command && !(ghost.tools ?? []).length) fail("声明了 command 但没有 tools");
if (ghost.locales && !ghost.locales.en) fail("声明 locales 时必须包含 en");
console.log(bad ? `\x1b[31m${bad} 项不兼容\x1b[0m` : `\x1b[32m兼容检查通过\x1b[0m${warnings ? `（${warnings} 条提醒）` : ""}`);
process.exit(bad ? 1 : 0);
NODE

[ "$full" = 1 ] || { dim "字段级完整校验：host-compat.sh --full（或交付前 ghost_forge_pack）"; exit 0; }

vitest="$dir/node_modules/.bin/vitest"
[ -x "$vitest" ] || die "--full 需要插件已安装依赖（pnpm --dir $dir install）"
sha="$(G rev-parse --short "$SRC_REF^{commit}")"
cache="$dir/node_modules/.cache/cindy-protocol/$sha"
if [ ! -f "$cache/packages/plugin-protocol/src/manifest.ts" ]; then
	mkdir -p "$cache"
	G archive "$SRC_REF" packages/plugin-protocol/src | tar -x -C "$cache"
fi
cat > "$cache/vitest.config.mjs" <<'CFG'
export default { test: { include: ["full-check.test.ts"], globals: true, reporters: ["dot"] } };
CFG
cat > "$cache/full-check.test.ts" <<'TS'
import { readFileSync } from "node:fs";
import { validateGhostManifest } from "./packages/plugin-protocol/src/manifest.ts";

test("validateGhostManifest", () => {
	const result = validateGhostManifest(JSON.parse(readFileSync(process.env.GHOST_JSON as string, "utf8"))) as {
		ok: boolean;
		reason?: string;
	};
	if (!result.ok) console.error(`\n✗ 宿主校验拒绝：${result.reason}\n`);
	expect(result.ok).toBe(true);
});
TS
if out="$(cd "$cache" && GHOST_JSON="$dir/ghost.json" NO_COLOR=1 "$vitest" run --config vitest.config.mjs 2>&1)"; then
	ok "宿主 validateGhostManifest（$SRC_REF）通过"
else
	reason="$(printf '%s\n' "$out" | grep -m1 "宿主校验拒绝" || true)"
	if [ -n "$reason" ]; then printf '%s\n' "$reason"; else printf '%s\n' "$out" | tail -15; fi
	die "宿主 validateGhostManifest（$SRC_REF）未通过"
fi
