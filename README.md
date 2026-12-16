# svarness — Svelte + Harness

![svarness: a terminal coding agent built with Svelte and OpenTUI](assets/readme-hero.png)

[![CI](https://img.shields.io/github/actions/workflow/status/spences10/svarness/ci.yml?branch=main&label=CI)](https://github.com/spences10/svarness/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/svarness)](https://www.npmjs.com/package/svarness)
[![npm downloads](https://img.shields.io/npm/dm/svarness)](https://www.npmjs.com/package/svarness)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node 26.4+](https://img.shields.io/badge/node-26.4%2B-5fa04e?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white)](https://svelte.dev)

svarness is a conversational coding harness built with Svelte. Ask a
question and get a streaming Markdown reply. Ask about the project and
the model inspects it with workspace tools. Ask for a change and it
edits files. Commands, reads and edits stay in the conversation. Click
a command for live output or an edited file for its diff. Chat runs in
the terminal. Type `/` to browse commands.

## Install and run

svarness runs on [Node.js](https://nodejs.org) 26.4 or later
(OpenTUI's native renderer uses `node:ffi`; the `svarness` command
starts Node with the flag it needs). Run it from npm in the project
you want to work on:

```sh
npx svarness@latest         # or: npm install -g svarness && svarness
npx svarness@latest --demo  # the offline guided tour, no account
npx svarness@latest --help
```

The workspace is the current directory; pass `--workspace DIR` to work
elsewhere. Add a provider with `/login`, pick this session's model
with `/model`, and save it for new sessions with `/model default` or
F2 → Model → Save as default ([providers](docs/providers.md)).

Start with `svarness "Explain this project"`, print one reply with
`svarness -p "Review my changes"`, or pick a saved chat with
`svarness --resume`. See
[command-line prompts](docs/getting-started.md#command-line-prompts)
for pipes and JSON output.

_Migrating from `/web`:_ For the last release with the browser twin,
run `npx svarness@0.12.0` and type `/web` in the terminal.

From source
([github.com/spences10/svarness](https://github.com/spences10/svarness)),
pnpm is the package manager and Vitest (through Vite+) the test
runner:

```sh
git clone https://github.com/spences10/svarness.git
cd svarness
pnpm install --frozen-lockfile
pnpm run start                # same flags, e.g. pnpm run start --demo
```

## Features

Each line links to the page that describes it.

- Slash commands, workspace tools and codemode:
  [commands](docs/commands.md).
- [Search files and folders with `@`](docs/mentions.md) in the
  composer. Ctrl+G previews a file, Enter inserts its path.
- Streaming Markdown with components (callouts, charts, trees,
  progress, details): [components](docs/components.md).
- Image attachments: [images](docs/images.md).
- File edits the model makes, applied at once as diffs:
  [file edits](docs/file-edits.md).
- [Shell commands](docs/shell.md): type `! git status` to share the
  result with the model or `!! git status` to keep it local.
- [Install or publish npm extensions](docs/custom-extensions.md#install-an-npm-extension).
  Turn packages, individual files and bundled features on or off in
  [F2 → Extensions](docs/settings.md#extensions). They use the same
  [extension API](docs/custom-extensions.md) for commands, prompts,
  composer keys, audio, tools, settings, themes and sandbox providers.
- Undo, rewind and branch:
  [undo-rewind-branch](docs/undo-rewind-branch.md).
- [Context window per model](docs/settings.md#context-and-compaction)
  in F2.
- Older turns summarised when the context fills up, or with
  `/compact`: [compaction](docs/compaction.md).
- Live widgets in a reply or pinned: [widgets](docs/widgets.md).
- Model-written views: [views](docs/views.md).
- The model offers a list to choose from:
  [ask_user](docs/ask-user.md).
- Ask “Could a cheaper model do this?” to see project results without
  starting a trial. [Save a replay](docs/workflows.md) to compare
  approaches on the same task, or say “Always use that approach for
  migrations” to save an editable [project skill](docs/skills.md).
  Type `/skill:` and press Tab to choose a skill by name.
- [Background agents](docs/agents.md) report through a team mailbox.
  Use `/agents` to open an agent's conversation and watch it live.
- [Software factories](docs/software-factories.md): test whether a
  reviewer improves your fixes and save a reusable agent team.
- Sandbox providers (Docker Cloud, Daytona) for agents, with keys,
  settings and clean-up: [sandboxes](docs/sandboxes.md).
- Language-server diagnostics, hover, definitions, references and
  symbols for the model: [lsp](docs/lsp.md).
- Tools from MCP servers you configure, declared to the model or
  called from codemode, in the terminal: [mcp](docs/mcp.md).
- [Project trust](docs/trust.md) before a project can add MCP servers
  or load its own extensions.
- Voice input through a speech provider you choose:
  [talk](docs/talk.md).
- Queue messages with Enter or redirect the current task with
  Ctrl+Enter: [queue](docs/queue.md).
- Thinking blocks and levels: [thinking](docs/thinking.md).
- Messages between live sessions across workspaces, saved sessions and
  history: [sessions](docs/sessions.md).
- Usage and telemetry: [usage](docs/usage.md).
- [Observability](docs/observability.md): `/observability` opens a
  standalone read-only browser dashboard; `/observability tui` opens
  the live trace in the terminal.
- Context sidecar for oversized tool output:
  [context sidecar](docs/context-sidecar.md).

## Try it without a model account

```sh
npx svarness --demo        # from source: pnpm run start --demo
```

A guided tour in a temporary workspace with a scripted model. Only the
model is simulated: files, edits, widgets, views, the context sidecar
and storage are real. It opens with a welcome that lists the steps;
type a step's phrase, its number or `next`. Steps are defined in
[packages/app/src/demo/tour.ts](packages/app/src/demo/tour.ts).

## Reference

- Keys: [docs/keys.md](docs/keys.md)
- Commands: [docs/commands.md](docs/commands.md)
- Settings (F2), including Reduce motion, prompt switches, personal
  role and themes: [docs/settings.md](docs/settings.md)
- Shell: [docs/shell.md](docs/shell.md)
- All pages: [docs/](docs/)

## Safety

Live chat sends conversation history and tool results to the model.
svarness does not restrict the model's tools: they read and write any
path your account can and run commands as you
([shell](docs/shell.md)). To add a restriction, write an extension
([custom extensions](docs/custom-extensions.md)).

## Layout

The [terminal](apps/terminal) runs conversations through
[core](packages/core) and connects services through
[app](packages/app). [Domain](packages/domain/src/index.ts) defines
the shared contracts and limits. [Rules](packages/rules/src/index.ts)
makes decisions over those values without a renderer, database or
model. For example, the terminal and [dashboard](apps/web) use the
same time range calculation. Package boundaries are enforced by
`pnpm run check`; see [AGENTS.md](AGENTS.md). The published package is
built by [build.ts](apps/terminal/build.ts); see
[docs/releases.md](docs/releases.md) for publishing. The
[extensions](extensions/) directory holds the agents, language server,
MCP, sandbox and talk packages. See
[how the terminal loads extensions](docs/extensions.md).

```sh
pnpm run format                   # apply Vite+ formatting and lint fixes
pnpm run check                     # lint, format, types and repo checks
pnpm run test                      # offline, all workspace packages
```

`pnpm run test:mutation` runs Stryker separately from the normal
suite. It downloads the runner on first use, changes a copy of the
composer key handling and runs its unit tests. A surviving mutation
means the selected tests still passed after that change. To check a
specific branch against terminal behaviour, pass the source range and
test command together:

```sh
pnpm run test:mutation --mutate packages/app/src/composer/key-plan.ts:82-82 \
  --commandRunner.command "vp test run apps/terminal/src/pins.test.ts packages/app/src/composer/key-plan.test.ts -t '/watch pins|ctrl keys'"
```

The original read-only prototype is at commit `cef146a`.
