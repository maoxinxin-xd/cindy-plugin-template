#!/usr/bin/env bash
# 新建插件（包装 pnpm new，先做环境体检）。参数原样透传给 scripts/new.mjs：
#   new-plugin.sh <id> --name 中文名 [--name-en "English"] [--desc 描述] [--desc-en ...]
#                 [--command cmd] [--node] [--no-install] [--no-git] [--gh]
# --gh 会在 GitHub 上建仓库并推送，属于对外操作：只有用户明确要求时才加。
set -eo pipefail
# shellcheck source=_lib.sh
. "$(dirname "$0")/_lib.sh"

[ -n "${1:-}" ] && [ "${1#-}" = "$1" ] || { sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 1; }
command -v node >/dev/null || die "需要 Node 22+"
command -v pnpm >/dev/null || die "需要 pnpm（corepack enable）"

node "$REPO_ROOT/scripts/doctor.mjs" >/dev/null 2>&1 || warn "环境体检有未通过项（pnpm --dir \"$REPO_ROOT\" check 查看），继续创建"
node "$REPO_ROOT/scripts/new.mjs" "$@"

apps="$(env_get APPS_DIR)"; apps="${apps:-apps}"
case "$apps" in /*) ;; *) apps="$REPO_ROOT/$apps" ;; esac
dir="$apps/$1"
[ -f "$dir/ghost.json" ] || exit 1
echo "插件目录：$dir"
dim "接下来：在 $dir 的 AGENTS.md「本插件约定」写下入口、权限、语言；然后 contract → host → webview → 测试。"
