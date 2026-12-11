#!/usr/bin/env bash
# 在官方插件源码（CINDY_OFFICIAL_PLUGINS_DIR）里找某个能力的真实用法，只读。
#
# 用法：
#   cindy-examples.sh list                    列出官方插件：id、版本、声明的能力字段
#   cindy-examples.sh field <ghost 字段>        哪些插件声明了该字段，并打印其声明（如 network、settingsHtml、node）
#   cindy-examples.sh grep <正则> [插件]        在源码里搜索（跳过 node_modules / dist）
#   cindy-examples.sh show <插件> [文件]         打印插件的 ghost.json 或指定文件
# 官方插件不一定使用本模板的架构：参考它们的宿主 API 用法，不照搬目录结构。
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

root="$(env_get CINDY_OFFICIAL_PLUGINS_DIR)"
[ -n "$root" ] && [ -d "$root" ] || die "CINDY_OFFICIAL_PLUGINS_DIR 不存在（${root:-未设置}）。可在 .env 里配置官方插件仓库的本地克隆；没有也不影响开发。"
cmd="${1:-list}"; shift || true

manifests() { find "$root" -maxdepth 3 -name ghost.json -not -path '*/node_modules/*' -not -path '*/dist/*' -not -path '*/.git/*' | sort; }

case "$cmd" in
	list)
		manifests | while read -r f; do
			node -e '
				const g = require(process.argv[1]); const skip = new Set(["$schema","schemaVersion","id","name","description","whenToUse","version","entry","icon","locales","keywords","author","releaseNotes","minCindyVersion","readme","manual","command"]);
				console.log(`${String(g.id).padEnd(28)} ${String(g.version ?? "").padEnd(9)} ${Object.keys(g).filter((k) => !skip.has(k)).join(", ")}`);
			' "$f" 2>/dev/null || true
		done ;;
	field)
		[ -n "${1:-}" ] || die "用法：cindy-examples.sh field <字段>"
		manifests | while read -r f; do
			node -e '
				const g = require(process.argv[1]); const v = g[process.argv[2]];
				if (v !== undefined) console.log(`── ${g.id}  (${process.argv[1]})\n${JSON.stringify(v, null, 2).split("\n").slice(0, 40).join("\n")}\n`);
			' "$f" "$1" 2>/dev/null || true
		done ;;
	grep)
		[ -n "${1:-}" ] || die "用法：cindy-examples.sh grep <正则> [插件]"
		target="$root${2:+/$2}"
		if command -v rg >/dev/null; then
			rg -n --max-columns 220 -g '!node_modules' -g '!dist' -g '!*.min.js' -g '!*.cindy' -e "$1" "$target" | sed "s#^$root/##" | head -200
		else
			grep -rnE --exclude-dir=node_modules --exclude-dir=dist --exclude='*.cindy' "$1" "$target" | sed "s#^$root/##" | cut -c1-220 | head -200
		fi ;;
	show)
		[ -n "${1:-}" ] || die "用法：cindy-examples.sh show <插件> [文件]"
		cat "$root/$1/${2:-ghost.json}" ;;
	-h | --help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//' ;;
	*) die "未知子命令 $cmd（--help 查看用法）" ;;
esac
