#!/usr/bin/env bash
# 按宿主版本读取 Cindy 源码（只用 git show / git grep，不 checkout、不改源码目录）。
#
# 用法（都可加 --ref <tag|commit|origin/main>，缺省按 CINDY_HOST_VERSION 解析）：
#   cindy-src.sh ref                         显示将要读取的引用
#   cindy-src.sh show <路径>[:起始行[-结束行]]  打印文件（可截取行号范围）
#   cindy-src.sh grep <正则> [路径...]         在该引用下搜索（默认搜插件相关目录）
#   cindy-src.sh ls <目录>                    列目录
#   cindy-src.sh changed [<旧引用>] [路径...]  对比旧引用（默认上一个 tag）到当前引用，插件相关文件改了什么
#   cindy-src.sh paths                       列出 .env 里的插件相关源码路径并检查是否存在
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

take_ref_arg "$@"
set -- "${ARGS[@]+"${ARGS[@]}"}"
cmd="${1:-ref}"; shift || true
require_src
resolve_ref "$REF_ARG"
G() { git -C "$CINDY_SRC" "$@"; }

plugin_paths() {
	local list; list="$(env_get CINDY_PLUGIN_SOURCE_PATHS)"
	printf '%s' "$list" | tr ',' '\n' | sed 's#/$##' | sed '/^$/d'
}

case "$cmd" in
	ref)
		echo "$SRC_REF  $(G log -1 --format='%h %cs' "$SRC_REF")"; note_ref ;;
	show)
		[ -n "${1:-}" ] || die "用法：cindy-src.sh show <路径>[:起始行[-结束行]]"
		spec="$1"; path="${spec%%:*}"; range=""
		[ "$path" != "$spec" ] && range="${spec#*:}"
		note_ref
		if [ -n "$range" ]; then
			start="${range%-*}"; end="${range#*-}"; [ "$end" = "$range" ] && end=$((start + 80))
			G show "$SRC_REF:$path" | awk -v s="$start" -v e="$end" 'NR>=s && NR<=e {printf "%6d  %s\n", NR, $0}'
		else
			G show "$SRC_REF:$path"
		fi ;;
	grep)
		[ -n "${1:-}" ] || die "用法：cindy-src.sh grep <正则> [路径...]"
		pattern="$1"; shift
		note_ref
		if [ $# -gt 0 ]; then
			G grep -n -E "$pattern" "$SRC_REF" -- "$@" | sed "s#^$SRC_REF:##" | trunc 240 || true
		else
			# 默认只搜宿主实现；手册用 cindy-manual.sh search
			dim "（只搜宿主实现：不含手册、设计文档和测试；要搜测试就显式给路径，搜手册用 cindy-manual.sh search）"
			# shellcheck disable=SC2046
			G grep -n -E "$pattern" "$SRC_REF" -- $(plugin_paths | grep -v -e "^$DOCS_PATH" -e '^docs/') ':(exclude,glob)**/__tests__/**' ':(exclude,glob)**/*.test.ts' | sed "s#^$SRC_REF:##" | trunc 240 || true
		fi ;;
	ls)
		note_ref; G ls-tree --name-only "$SRC_REF" "${1:-.}/" | sed "s#^${1:-.}/##" ;;
	changed)
		old="${1:-}"; [ $# -gt 0 ] && shift
		if [ -z "$old" ]; then old="$(G describe --tags --abbrev=0 "$SRC_REF^" 2>/dev/null || true)"; fi
		[ -n "$old" ] || die "找不到上一个 tag，请指定：cindy-src.sh changed <旧引用>"
		echo "$old → $SRC_REF"
		if [ $# -gt 0 ]; then G diff --stat "$old" "$SRC_REF" -- "$@"
		else
			# shellcheck disable=SC2046
			G diff --stat "$old" "$SRC_REF" -- $(plugin_paths) "$DOCS_PATH"
		fi ;;
	paths)
		note_ref; echo "插件相关源码（$SRC_REF）："
		plugin_paths | while read -r p; do
			if G cat-file -e "$SRC_REF:$p" 2>/dev/null; then ok "$p"; else warn "缺失 $p"; fi
		done ;;
	-h | --help) show_help ;;
	*) die "未知子命令 $cmd（--help 查看用法）" ;;
esac
