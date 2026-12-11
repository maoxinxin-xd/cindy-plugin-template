# shellcheck shell=bash
# 公共函数：定位模板仓、读取 .env、解析 Cindy 源码引用。由同目录脚本 source，不单独执行。
# 兼容 macOS 自带 bash 3.2（不用关联数组 / mapfile）。

SKILL_SCRIPTS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SKILL_SCRIPTS/../../../.." && pwd)"

if [ -t 1 ]; then
	C_OK=$'\033[32m'; C_WARN=$'\033[33m'; C_BAD=$'\033[31m'; C_DIM=$'\033[2m'; C_END=$'\033[0m'
else
	C_OK=""; C_WARN=""; C_BAD=""; C_DIM=""; C_END=""
fi
ok() { printf '%s✓%s %s\n' "$C_OK" "$C_END" "$*"; }
warn() { printf '%s!%s %s\n' "$C_WARN" "$C_END" "$*" >&2; }
die() { printf '%s✗%s %s\n' "$C_BAD" "$C_END" "$*" >&2; exit 1; }
dim() { printf '%s%s%s\n' "$C_DIM" "$*" "$C_END"; }

# 读取单个变量：进程环境 > .env > .env.example；展开开头的 ~ 与 $HOME
env_get() {
	local key="$1" value="" file
	eval "value=\${$key-}"
	if [ -z "$value" ]; then
		for file in "$REPO_ROOT/.env" "$REPO_ROOT/.env.example"; do
			[ -f "$file" ] || continue
			value="$(grep -E "^[[:space:]]*$key=" "$file" | tail -1 | sed -E "s/^[[:space:]]*$key=//; s/^['\"]//; s/['\"][[:space:]]*$//")"
			[ -n "$value" ] && break
		done
	fi
	value="${value/#\~/$HOME}"
	value="${value//\$HOME/$HOME}"
	value="${value//\$\{HOME\}/$HOME}"
	printf '%s' "$value"
}

# 写入 .env（不存在则从 .env.example 复制）；已有同名变量就替换
env_set() {
	local key="$1" value="$2" file="$REPO_ROOT/.env" tmp
	[ -f "$file" ] || cp "$REPO_ROOT/.env.example" "$file"
	tmp="$(mktemp "${TMPDIR:-/tmp}/cindy-env.XXXXXX")"
	if grep -qE "^[[:space:]]*$key=" "$file"; then
		awk -v k="$key" -v v="$value" 'BEGIN{done=0} $0 ~ "^[[:space:]]*"k"=" && !done {print k"="v; done=1; next} {print}' "$file" >"$tmp"
	else
		cat "$file" >"$tmp"
		printf '%s=%s\n' "$key" "$value" >>"$tmp"
	fi
	mv "$tmp" "$file"
}

CINDY_SRC="$(env_get CINDY_SOURCE_DIR)"
HOST_VERSION="$(env_get CINDY_HOST_VERSION)"
HOST_VERSION="${HOST_VERSION#v}"
DOCS_PATH="$(env_get CINDY_PLUGIN_DOCS_PATH)"
DOCS_PATH="${DOCS_PATH:-apps/desktop/resources/system-skills/cindy-plugin-creator}"

require_src() {
	[ -n "$CINDY_SRC" ] && git -C "$CINDY_SRC" rev-parse --git-dir >/dev/null 2>&1 ||
		die "没有可用的 Cindy 源码（CINDY_SOURCE_DIR=${CINDY_SRC:-未设置}）。先运行：$SKILL_SCRIPTS/cindy-setup.sh --clone 或 --source <目录>"
}

ref_exists() { git -C "$CINDY_SRC" rev-parse --verify -q "$1^{commit}" >/dev/null 2>&1; }

# 解析要读的源码引用：--ref 显式指定 > v<宿主版本> > v<宿主版本>-beta > origin/main > HEAD
# 结果写入 SRC_REF；SRC_REF_NOTE 说明是否精确匹配宿主版本
resolve_ref() {
	local wanted="${1:-}"
	SRC_REF_NOTE=""
	if [ -n "$wanted" ]; then
		ref_exists "$wanted" || die "引用 $wanted 不存在（先 cindy-setup.sh --fetch）"
		SRC_REF="$wanted"; return
	fi
	if [ -n "$HOST_VERSION" ] && ref_exists "v$HOST_VERSION"; then SRC_REF="v$HOST_VERSION"; return; fi
	if [ -n "$HOST_VERSION" ] && ref_exists "v$HOST_VERSION-beta"; then
		SRC_REF="v$HOST_VERSION-beta"; SRC_REF_NOTE="宿主 $HOST_VERSION 没有正式 tag，按 $SRC_REF 核对"; return
	fi
	if ref_exists origin/main; then
		SRC_REF="origin/main"
		SRC_REF_NOTE="${HOST_VERSION:+找不到 v$HOST_VERSION 的 tag，}按 origin/main 核对（可能比宿主新）"; return
	fi
	SRC_REF="HEAD"; SRC_REF_NOTE="按当前检出版本核对（未必与宿主一致）"
}

# 从参数里取出 --ref <x>，其余参数放进 ARGS 数组
take_ref_arg() {
	REF_ARG=""; ARGS=()
	while [ $# -gt 0 ]; do
		case "$1" in
			--ref) REF_ARG="${2:-}"; shift 2 ;;
			--ref=*) REF_ARG="${1#--ref=}"; shift ;;
			*) ARGS+=("$1"); shift ;;
		esac
	done
}

note_ref() { [ -n "${SRC_REF_NOTE:-}" ] && dim "（$SRC_REF_NOTE）" >&2; return 0; }

# 打印调用脚本开头的注释块（第 2 行起，到第一行非注释为止）作为帮助。
show_help() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"; }

# 按字符（不是字节）截断长行，避免中文被截成乱码。
trunc() { perl -CSD -ne 'chomp; print length($_) > '"$1"' ? substr($_, 0, '"$1"') . "\x{2026}\n" : "$_\n"'; }
