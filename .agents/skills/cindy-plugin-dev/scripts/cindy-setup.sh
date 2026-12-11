#!/usr/bin/env bash
# 配置 Cindy 宿主源码与版本（写入模板仓根目录的 .env）。
#
# 用法：
#   cindy-setup.sh                      查看当前配置与建议（默认，只读）
#   cindy-setup.sh --source <目录>       使用已有的 Cindy 源码克隆
#   cindy-setup.sh --clone [目录]        克隆 CINDY_REPO_URL（默认克隆到 ~/cindy-src）并写入 .env
#   cindy-setup.sh --fetch              git fetch --tags --prune origin（只更新远程引用，不切分支）
#   cindy-setup.sh --detect-host        检测本机已安装的 Cindy 版本并写入 CINDY_HOST_VERSION
#   cindy-setup.sh --host-version 0.1.173   手动设置宿主版本
#   cindy-setup.sh --min-version 0.1.172    设置新插件默认的 minCindyVersion
# 可组合：cindy-setup.sh --clone --detect-host
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

changed=0
while [ $# -gt 0 ]; do
	case "$1" in
		--source)
			dir="${2:-}"; shift 2 || die "--source 需要目录"
			dir="${dir/#\~/$HOME}"
			git -C "$dir" rev-parse --git-dir >/dev/null 2>&1 || die "$dir 不是 git 仓库"
			env_set CINDY_SOURCE_DIR "$dir"; CINDY_SRC="$dir"; changed=1; ok "CINDY_SOURCE_DIR=$dir" ;;
		--clone)
			dir="$HOME/cindy-src"
			if [ -n "${2:-}" ] && [ "${2#--}" = "$2" ]; then dir="${2/#\~/$HOME}"; shift; fi
			shift
			url="$(env_get CINDY_REPO_URL)"; url="${url:-https://github.com/makecindy/cindy.git}"
			if [ -d "$dir/.git" ]; then warn "$dir 已存在，直接使用"; else
				dim "git clone --filter=blob:none $url $dir"
				git clone --filter=blob:none "$url" "$dir"
			fi
			env_set CINDY_SOURCE_DIR "$dir"; CINDY_SRC="$dir"; changed=1; ok "CINDY_SOURCE_DIR=$dir" ;;
		--fetch)
			shift; require_src
			dim "git -C $CINDY_SRC fetch --tags --prune origin"
			git -C "$CINDY_SRC" fetch --tags --prune origin && ok "已更新远程引用" ;;
		--detect-host)
			shift; detected=""
			for app in "/Applications/Cindy.app" "$HOME/Applications/Cindy.app"; do
				[ -d "$app" ] && detected="$(defaults read "$app/Contents/Info" CFBundleShortVersionString 2>/dev/null || true)"
				[ -n "$detected" ] && break
			done
			if [ -z "$detected" ]; then
				warn "没检测到已安装的 Cindy（只支持 macOS 的 /Applications/Cindy.app）。在 Cindy「关于」里查看后用 --host-version 设置"
			else
				env_set CINDY_HOST_VERSION "$detected"; HOST_VERSION="$detected"; changed=1; ok "CINDY_HOST_VERSION=$detected"
			fi ;;
		--host-version)
			[ -n "${2:-}" ] || die "--host-version 需要版本号"
			env_set CINDY_HOST_VERSION "${2#v}"; HOST_VERSION="${2#v}"; changed=1; ok "CINDY_HOST_VERSION=${2#v}"; shift 2 ;;
		--min-version)
			[ -n "${2:-}" ] || die "--min-version 需要版本号"
			env_set MIN_CINDY_VERSION "${2#v}"; changed=1; ok "MIN_CINDY_VERSION=${2#v}"; shift 2 ;;
		-h | --help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
		*) die "未知参数 $1（--help 查看用法）" ;;
	esac
done

# 状态汇总
echo
echo "模板仓     $REPO_ROOT"
[ -f "$REPO_ROOT/.env" ] && echo ".env       已存在" || warn ".env 不存在，正在用 .env.example 的默认值（任何 --xxx 设置都会自动创建 .env）"
if [ -n "$CINDY_SRC" ] && git -C "$CINDY_SRC" rev-parse --git-dir >/dev/null 2>&1; then
	echo "Cindy 源码 $CINDY_SRC"
	echo "  当前分支 $(git -C "$CINDY_SRC" branch --show-current 2>/dev/null || echo '?')  $(git -C "$CINDY_SRC" log -1 --format='%h %cs' 2>/dev/null)"
	echo "  origin/main $(git -C "$CINDY_SRC" log -1 --format='%h %cs' origin/main 2>/dev/null || echo '（无，先 --fetch）')"
	echo "  最新 tag $(git -C "$CINDY_SRC" tag --sort=-creatordate | head -1)"
	resolve_ref ""
	echo "宿主版本   ${HOST_VERSION:-未设置} → 读源码用 $SRC_REF"
	[ -n "$SRC_REF_NOTE" ] && warn "$SRC_REF_NOTE"
	if git -C "$CINDY_SRC" cat-file -e "$SRC_REF:$DOCS_PATH/SKILL.md" 2>/dev/null; then
		echo "插件手册   $SRC_REF:$DOCS_PATH"
	else
		warn "在 $SRC_REF 找不到插件手册 $DOCS_PATH（源码结构可能变了，更新 .env 的 CINDY_PLUGIN_DOCS_PATH）"
	fi
else
	warn "Cindy 源码不可用（CINDY_SOURCE_DIR=${CINDY_SRC:-未设置}）→ cindy-setup.sh --clone 或 --source <目录>"
fi
[ -z "$HOST_VERSION" ] && warn "未设置宿主版本 → cindy-setup.sh --detect-host 或 --host-version x.y.z"
echo "新插件 minCindyVersion 默认 $(env_get MIN_CINDY_VERSION)"
[ "$changed" = 1 ] && dim "已写入 $REPO_ROOT/.env"
exit 0
