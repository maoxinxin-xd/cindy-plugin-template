#!/usr/bin/env bash
# 交付前的质量闸门：宿主兼容（含宿主 validateGhostManifest）→ pnpm check → pnpm build → 产物冒烟 → 产物摘要。
#
# 用法：plugin-gate.sh [插件目录] [--skip-compat] [--summary]
#   --summary      只打印 dist/package 摘要（已构建过时用）
# 全部通过后打印 dist/package 的绝对路径，交给 ghost_forge_pack / ghost_forge_install。
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

dir="$PWD"; skip_compat=0; summary_only=0
for arg in "$@"; do
	case "$arg" in
		--skip-compat) skip_compat=1 ;;
		--summary) summary_only=1 ;;
		-h | --help) show_help; exit 0 ;;
		*) dir="$arg" ;;
	esac
done
dir="$(cd "$dir" && pwd)"
[ -f "$dir/ghost.json" ] && [ -f "$dir/package.json" ] || die "$dir 不是插件目录（缺 ghost.json / package.json）"

run() {
	local label="$1"; shift
	local start=$SECONDS
	printf '▸ %s … ' "$label"
	if out="$("$@" 2>&1)"; then
		printf '%s✓%s %ss\n' "$C_OK" "$C_END" $((SECONDS - start))
	else
		printf '%s✗%s\n' "$C_BAD" "$C_END"
		printf '%s\n' "$out" | tail -40
		exit 1
	fi
}

has_node=$(node -e 'process.stdout.write(require(process.argv[1]).node ? "1" : "")' "$dir/ghost.json" 2>/dev/null || true)

if [ "$summary_only" = 0 ]; then
	[ -d "$dir/node_modules" ] || run "pnpm install" pnpm --dir "$dir" install
	if [ "$skip_compat" = 0 ]; then
		if [ -n "$CINDY_SRC" ] && git -C "$CINDY_SRC" rev-parse --git-dir >/dev/null 2>&1; then
			run "宿主兼容（host-compat --full，宿主自己的清单校验）" "$SKILL_SCRIPTS/host-compat.sh" "$dir" --full
		else
			warn "没有 Cindy 源码，跳过宿主兼容检查（cindy-setup.sh --clone 后可用）"
		fi
	fi
	run "pnpm check（类型 / lint / 设计规范 / 测试）" pnpm --dir "$dir" check
	run "pnpm build（打包 + 安装包体检）" pnpm --dir "$dir" build
	if [ -f "$dir/scripts/smoke.mjs" ]; then
		run "构建产物冒烟（main.js 与工具注册${has_node:+、Node worker}）" pnpm --dir "$dir" smoke
	else
		warn "跳过构建产物冒烟：插件没有 scripts/smoke.mjs（模板 < 1.1.0），在模板仓运行 pnpm sync <id> --write 获取"
	fi
fi

pkg="$dir/dist/package"
[ -f "$pkg/ghost.json" ] || die "没有 $pkg/ghost.json，先 pnpm build"
echo
node - "$pkg" <<'NODE'
const fs = require("node:fs"), path = require("node:path");
const dir = process.argv[2];
const g = JSON.parse(fs.readFileSync(path.join(dir, "ghost.json"), "utf8"));
const walk = (d) => fs.readdirSync(d).flatMap((n) => { const p = path.join(d, n); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dir).filter((f) => !f.endsWith(".cindy"));
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const size = (f) => fs.existsSync(path.join(dir, f)) ? kb(fs.statSync(path.join(dir, f)).size) : "缺失";
const surfaces = ["mainView", "panel", "taskView", "settingsHtml", "card"].filter((k) => g[k]);
const caps = ["confirm", "form", "network", "fs", "library", "notify", "badge", "subscribe", "agent", "node", "pick", "preview", "workspace"].filter((k) => g[k]);
console.log(`${g.name}（${g.id}）v${g.version}  minCindyVersion ${g.minCindyVersion ?? "未设置"}`);
console.log(`入口    ${surfaces.join("、") || "无界面"}${g.command ? `  ·  /${g.command}` : ""}`);
console.log(`能力    ${caps.join("、") || "无"}`);
console.log(`工具    ${(g.tools ?? []).map((t) => t.name).join("、") || "无"}`);
console.log(`语言    ${Object.keys(g.locales ?? {}).join("、") || "未声明"}`);
console.log(`体积    main.js ${size(g.entry ?? "main.js")}${g.node ? `  ·  ${g.node.entry} ${size(g.node.entry)}` : ""}  ·  共 ${files.length} 个文件 ${kb(files.reduce((s, f) => s + fs.statSync(f).size, 0))}`);
console.log(`releaseNotes ${g.releaseNotes ? "已写" : "未写（首次上架可省略，后续提审必须写）"}`);
console.log(`\nForge 源目录：${dir}`);
NODE
dim "下一步：ghost_forge_pack（只打包）或在用户要求时 ghost_forge_install（装进当前 Cindy），dir 传上面的绝对路径。"
