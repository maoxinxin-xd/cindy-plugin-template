#!/usr/bin/env bash
# 读取与宿主版本对应的 Cindy 官方插件制作手册（cindy-plugin-creator Skill 的源码副本）。
#
# 用法（可加 --ref <tag>）：
#   cindy-manual.sh list                  列出全部章节：文件名、大小、标题
#   cindy-manual.sh read <章节>            读整章；章节可写 node-worker / plugin-node-worker / §4.12
#   cindy-manual.sh toc <章节>             只看该章的小标题（大章节先看目录再按需读）
#   cindy-manual.sh section <章节> <小标题关键字>   只打印某个小标题下的内容
#   cindy-manual.sh search <正则>          全手册搜索（含行号）
#   cindy-manual.sh examples              列出手册自带的示例插件文件
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

take_ref_arg "$@"
set -- "${ARGS[@]+"${ARGS[@]}"}"
cmd="${1:-list}"; shift || true

if [ -z "$CINDY_SRC" ] || ! git -C "$CINDY_SRC" rev-parse --git-dir >/dev/null 2>&1; then
	die "没有 Cindy 源码，读不到手册副本。可以：1) $SKILL_SCRIPTS/cindy-setup.sh --clone；或 2) 在 Cindy 里直接使用 cindy-plugin-creator Skill / ghost_forge_guide 工具读手册。"
fi
resolve_ref "$REF_ARG"
REFS="$DOCS_PATH/references"
G() { git -C "$CINDY_SRC" "$@"; }

# 章节名 → 文件路径：支持 "node-worker"、"plugin-node-worker(.md)"、"§4.12"/"4.12"
resolve_chapter() {
	local q="$1" f
	case "$q" in
		SKILL | SKILL.md | skill) echo "$DOCS_PATH/SKILL.md"; return ;;
	esac
	q="${q%.md}"
	for f in "$REFS/$q.md" "$REFS/plugin-$q.md"; do
		if G cat-file -e "$SRC_REF:$f" 2>/dev/null; then echo "$f"; return; fi
	done
	local num="${q#§}"
	if printf '%s' "$num" | grep -qE '^[0-9]+(\.[0-9]+)*[a-z]?$'; then
		f="$(G show "$SRC_REF:$DOCS_PATH/SKILL.md" | grep -F "§$num）" | grep -oE 'references/[a-z0-9-]+\.md' | head -1)"
		[ -n "$f" ] && { echo "$DOCS_PATH/$f"; return; }
		f="$(G grep -l -E "^#+ .*§?$num([^0-9.]|$)" "$SRC_REF" -- "$REFS" 2>/dev/null | head -1 | sed "s#^$SRC_REF:##")"
		[ -n "$f" ] && { echo "$f"; return; }
	fi
	die "找不到章节 $1（cindy-manual.sh list 查看全部）"
}

case "$cmd" in
	list)
		note_ref
		G ls-tree --name-only "$SRC_REF" "$REFS/" | grep '\.md$' | while read -r f; do
			title="$(G show "$SRC_REF:$f" | grep -m1 -E '^#{1,2} ' | sed -E 's/^#+ //' | cut -c1-60)"
			printf '%-34s %6s  %s\n' "$(basename "$f" .md)" "$(G cat-file -s "$SRC_REF:$f")" "$title"
		done ;;
	read)
		[ -n "${1:-}" ] || die "用法：cindy-manual.sh read <章节>"
		f="$(resolve_chapter "$1")"; note_ref; dim "== $f @ $SRC_REF" >&2; G show "$SRC_REF:$f" ;;
	toc)
		[ -n "${1:-}" ] || die "用法：cindy-manual.sh toc <章节>"
		f="$(resolve_chapter "$1")"; note_ref
		G show "$SRC_REF:$f" | awk '/^```/{code=!code} !code && /^#{1,4} /{printf "%5d  %s\n", NR, $0}' ;;
	section)
		[ -n "${2:-}" ] || die "用法：cindy-manual.sh section <章节> <小标题关键字>"
		f="$(resolve_chapter "$1")"; note_ref
		text="$(G show "$SRC_REF:$f")"
		out="$(printf '%s\n' "$text" | awk -v key="$2" '
			/^```/{code=!code}
			!code && /^#{1,6} / {
				match($0, /^#+/); level=RLENGTH
				if (printing && level <= start) exit
				if (!printing && index($0, key)) { printing=1; start=level }
			}
			printing { print }')"
		if [ -n "$out" ]; then printf '%s\n' "$out"; else
			# 不是小标题（常见于加粗段落）：打印首个命中处前 3 行、后 60 行
			line="$(printf '%s\n' "$text" | grep -n -F -m1 -- "$2" | cut -d: -f1)"
			[ -n "$line" ] || die "在 $f 里找不到「$2」"
			dim "（不是小标题，显示第 $line 行附近）" >&2
			printf '%s\n' "$text" | awk -v s=$((line - 3)) -v e=$((line + 60)) 'NR>=s && NR<=e {printf "%5d  %s\n", NR, $0}'
		fi ;;
	search)
		[ -n "${1:-}" ] || die "用法：cindy-manual.sh search <正则>"
		note_ref; G grep -n -i -E "$1" "$SRC_REF" -- "$DOCS_PATH" | sed "s#^$SRC_REF:$DOCS_PATH/##" | cut -c1-220 || true ;;
	examples)
		note_ref; G ls-tree -r --name-only "$SRC_REF" "$REFS/examples/" | sed "s#^$REFS/##" ;;
	-h | --help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//' ;;
	*) die "未知子命令 $cmd（--help 查看用法）" ;;
esac
