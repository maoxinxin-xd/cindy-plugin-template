# Cindy Plugin Template

[English](README.md) | [简体中文](README.zh-CN.md)

One command generates a **standalone** Cindy plugin repository with the architecture, UI rules, tests, build and guardrails already in place, so you don't have to explain them to an AI (or a teammate) every time.

```bash
cp .env.example .env                           # adjust to your machine (Cindy source path, host version, GitHub owner)
pnpm check                                     # environment check
pnpm new my-plugin --name "My Plugin"          # generates apps/my-plugin (its own git repo, dependencies installed)
pnpm new my-tool --name "Local Tool" --node    # with a bundled Node worker (local-machine capabilities)
pnpm new my-guide --name "My Guide" --manual   # manual-only plugin: no UI, no tools, no Node, no dependencies
```

Then:

```bash
cd apps/my-plugin
pnpm dev      # browser preview: UI + simulated host + the same backend source
pnpm check    # tsc + biome (import firewall) + design checks + end-to-end tests
pnpm build    # produces dist/package/; ask the Agent in Cindy to install it with ghost_forge_install
```

Requires Node >= 22 and pnpm.

## Build with an AI (recommended)

The repo ships an Agent Skill, [`.agents/skills/cindy-plugin-dev`](.agents/skills/cindy-plugin-dev/SKILL.md) (Claude Code reads it through the `.claude/skills/` symlink). Open Cindy, Claude Code or Codex in this repo and say "build me a plugin that does X". The Agent configures the Cindy source and host version first, then creates, implements, gates and packages the plugin following this template's architecture.

The scripts the Skill uses can also be run by hand:

```bash
S=.agents/skills/cindy-plugin-dev/scripts
$S/cindy-setup.sh --clone            # clone the Cindy source (or --source <existing clone>)
$S/cindy-setup.sh --detect-host      # read the local Cindy version (macOS)
$S/cindy-manual.sh toc node-worker   # read the official plugin manual for your host version
$S/cindy-src.sh grep 'cindy.confirm' # search the host source at your host version
$S/plugin-gate.sh apps/my-plugin     # pre-delivery gate: host compat -> check -> build -> smoke
```

## Layout

```
cindy-plugin-template/
├── template/            the template itself (placeholders such as __PLUGIN_ID__ are filled in by pnpm new)
│   ├── src/contract     contracts shared by all three sides (Zod + oRPC)
│   ├── src/host         backend main.js (authoritative state, Agent tools)
│   ├── src/node         optional bundled Node worker
│   ├── src/webview      UI (React 19 + Tailwind v4 + shadcn/ui style)
│   ├── src/kit          [managed] channel / relay / projection / store / tool dispatch
│   ├── src/dev          [managed] simulated host for browser preview
│   ├── scripts/         [managed] build / check-bundle / check-design / bump
│   └── docs/            [managed] architecture.md, design.md (UI rules)
├── template-manual/     the manual-only template (zero dependencies; `pnpm new --manual`)
├── apps/                generated plugins (each is its own repo; not tracked here)
├── scripts/             new / sync / list / doctor / cindy-source / verify
├── docs/                workflow, Cindy source cross-reference, lessons learned
├── .agents/skills/      cindy-plugin-dev: architecture, host capability index, recipes, delivery, troubleshooting, shell scripts
└── .env.example         Cindy source path, host version, GitHub owner
```

"Managed" files are owned by the template: `pnpm sync` rewrites them in existing plugins, so don't edit them inside a plugin.

## Commands

| Command | What it does |
|---|---|
| `pnpm new <id> [--name ...] [--name-en ...] [--desc ...] [--command ...] [--node \| --manual] [--gh] [--no-install] [--no-git]` | Generate a plugin into `apps/<id>`; `--manual` makes a manual-only plugin |
| `pnpm apps` | List plugins with their versions and template versions |
| `pnpm sync [id...] [--write]` | Sync the template's managed parts into existing plugins; preview by default |
| `pnpm check` | Environment check: Node / pnpm / git, `.env`, Cindy source and plugin source paths, template version of each plugin |
| `pnpm cindy:source [status\|fetch\|paths\|show <path>] [--ref <tag>]` | Inspect / update the Cindy source; reads files at the host version's tag using `git show` only, never switching branches |
| `pnpm verify` | Self-test after changing a template: generates a plain, a Node and a manual-only plugin in a temp dir and runs check, build and smoke; also confirms the manual check rejects scripts, oversized files and dead links |

## Docs

- [`.agents/skills/cindy-plugin-dev/SKILL.md`](.agents/skills/cindy-plugin-dev/SKILL.md): the AI entry point; `references/` covers architecture, host capability index, recipes, delivery and troubleshooting
- [`template/docs/architecture.md`](template/docs/architecture.md): architecture, data flow, dual-mode transport, directory conventions
- [`template/docs/design.md`](template/docs/design.md): UI design rules
- [`template/AGENTS.md`](template/AGENTS.md): plugin development guardrails
- [`docs/workflow.md`](docs/workflow.md): the full flow from creation to publishing, and how to upgrade plugins to a newer template
- [`docs/cindy-host-reference.md`](docs/cindy-host-reference.md): host interfaces the template depends on and where they live in the Cindy source
- [`docs/lessons.md`](docs/lessons.md): lessons learned from earlier plugins

Most of the longer docs are currently written in Chinese.

## Manual-only plugins

A plugin can ship nothing but a bundled manual (`manual/<unit>/MANUAL.md`) that the Agent reads on demand with `ghost_manual`. The host enforces: at most 8 units, `.md` files only (no scripts), 64KB per file, descriptions up to 300 characters, and an `entry` (a placeholder `main.js`) is still required, while `command` is not allowed without tools. `pnpm check` and `pnpm build` validate all of this. Plugins with tools get the same manual check through `check-bundle`.

## Maintaining the template

1. Change `template/` (or `template-manual/`). `scripts/lib/manual.mjs` must stay identical in both; `pnpm verify` checks it.
2. Make `pnpm verify` pass.
3. Bump `version` in `package.json` (each plugin's `.cindy-template.json` records it).
4. Commit; run `pnpm sync <id> --write` inside each plugin to pick up the update.
