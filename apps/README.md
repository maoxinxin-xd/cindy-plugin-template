# apps/

`pnpm new <id>` 生成的插件都放在这里。**每个插件都是独立的 git 仓库**（各自的 node_modules、lockfile、GitHub 远程），外层模板仓通过 `.gitignore` 忽略本目录下除这份说明外的全部内容。

- 新建：`pnpm new my-plugin --name 我的插件 [--node | --manual] [--gh]`（`--manual` 只含随包手册）
- 列表：`pnpm apps`
- 同步模板更新：`pnpm sync`（预览）→ `pnpm sync my-plugin --write`
- 把插件搬到别处也可以：它不依赖外层仓的任何文件。
