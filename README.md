# svarness — Svelte + Harness

![svarness: a coding harness built with Svelte, for your terminal and your browser](assets/readme-hero.png)

[![CI](https://img.shields.io/github/actions/workflow/status/spences10/svarness/ci.yml?branch=main&label=CI)](https://github.com/spences10/svarness/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/svarness)](https://www.npmjs.com/package/svarness)
[![npm downloads](https://img.shields.io/npm/dm/svarness)](https://www.npmjs.com/package/svarness)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Built with Bun](https://img.shields.io/badge/built%20with-Bun-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white)](https://svelte.dev)

svarness is a conversational coding harness built with Svelte. Ask a
question and get a streaming Markdown reply. Ask about the project and
the model inspects it with workspace tools. Ask for a change and it
edits files, showing each change as a diff in the chat. It runs in the
terminal, with a browser twin for the same session. Type `/` to browse
commands.

## Install and run

svarness runs on [Bun](https://bun.sh) 1.4.5 or later (it uses
`bun:sqlite`, `Bun.serve` and OpenTUI's native renderer). Run it from
npm in the project you want to work on:

```sh
bunx svarness@latest         # or: bun add -g svarness && svarness
bunx svarness@latest --demo  # the offline guided tour, no account
bunx svarness@latest --help
```

`bunx` keeps the version it fetched first; `@latest` asks npm for the
newest. Bun may report one blocked postinstall, from `protobufjs` (a
dependency of the Gemini client in Pi): it only prints version
warnings, and svarness works without it.

The workspace is the current directory; pass `--workspace DIR` to work
elsewhere. Add a provider with `/login` and pick a model with `/model`
([providers](docs/providers.md)).

From source
([github.com/spences10/svarness](https://github.com/spences10/svarness)),
Bun is also the package manager and test runner:

```sh
git clone https://github.com/spences10/svarness.git
cd svarness
bun install --frozen-lockfile
bun run start                # same flags, e.g. bun run start --demo
```

## Features

Each line links to the page that describes it.

- Slash commands, workspace tools and codemode:
  [commands](docs/commands.md).
- `@` mentions of workspace files and folders:
  [mentions](docs/mentions.md).
- Streaming Markdown with components (callouts, charts, trees,
  progress, details): [components](docs/components.md).
- Image attachments: [images](docs/images.md).
- Edits applied at once or reviewed first:
  [edit modes](docs/edit-modes.md).
- Shell commands the model can run, with review:
  [shell](docs/shell.md).
- A secrets denylist and outside-workspace write rules, set in policy
  files: [guardrails](docs/guardrails.md).
- A command run after every turn that changed files:
  [check](docs/check.md).
- Undo, rewind and branch:
  [undo-rewind-branch](docs/undo-rewind-branch.md).
- Older turns summarised when the context fills up, or with
  `/compact`: [compaction](docs/compaction.md).
- Live widgets in a reply or pinned: [widgets](docs/widgets.md).
- Model-written views: [views](docs/views.md).
- The model offers a list to choose from, answered in the terminal or
  the browser: [ask_user](docs/ask-user.md).
- Agents the model starts in the background, reporting through a team
  mailbox, listed in a panel under the composer and opened to watch
  live, in the terminal and the browser: [agents](docs/agents.md).
- Sandbox providers (Docker Cloud, Daytona) for agents, with keys,
  settings and clean-up: [sandboxes](docs/sandboxes.md).
- Language-server diagnostics, hover, definitions, references and
  symbols for the model: [lsp](docs/lsp.md).
- Tools from MCP servers you configure, declared to the model or
  called from codemode, in the terminal: [mcp](docs/mcp.md).
- Project trust, asked once per folder, before a project file may
  start MCP servers: [trust](docs/trust.md).
- Voice input through a speech provider you choose:
  [talk](docs/talk.md).
- Queued and steering messages while a reply runs:
  [queue](docs/queue.md).
- Thinking blocks and levels: [thinking](docs/thinking.md).
- Messages between live sessions in one workspace, saved sessions and
  history: [sessions](docs/sessions.md).
- Usage and telemetry: [usage](docs/usage.md).
- Tool arguments, results and errors kept for diagnosis:
  [observability](docs/observability.md).
- Context sidecar for oversized tool output:
  [context sidecar](docs/context-sidecar.md).
- Browser twin (`/web`): [web](docs/web.md).

## Try it without a model account

```sh
bunx svarness --demo        # from source: bun run start --demo
```

A guided tour in a temporary workspace with a scripted model. Only the
model is simulated: files, edits, the check, widgets, views, the
context sidecar and storage are real. It opens with a welcome that
lists the steps; type a step's phrase, its number or `next`. Steps are
defined in
[apps/terminal/src/demo/tour.ts](apps/terminal/src/demo/tour.ts).

## Reference

- Keys: [docs/keys.md](docs/keys.md)
- Commands: [docs/commands.md](docs/commands.md)
- Settings (F2), including Approvals in both the terminal and browser,
  personal role and themes: [docs/settings.md](docs/settings.md)
- Guardrails: [docs/guardrails.md](docs/guardrails.md)
- Shell: [docs/shell.md](docs/shell.md)
- All pages: [docs/](docs/)

## Safety

Live chat sends conversation history and tool results to the model.
Review rules, the denylist and their settings are in
[guardrails](docs/guardrails.md) and [shell](docs/shell.md). The check
command is not sandboxed: it inherits the process environment and runs
as your account, so use a trusted project and check command.

## Layout

Workspace packages live in [`packages/`](packages) and the apps in
[`apps/terminal`](apps/terminal) and [`apps/web`](apps/web). Package
boundaries are enforced by `bun run check`; see
[AGENTS.md](AGENTS.md). The published package is built by
[build.ts](apps/terminal/build.ts); see
[docs/releases.md](docs/releases.md) for publishing. Terminal
extensions such as /talk each live in a folder; see
[docs/extensions.md](docs/extensions.md).

```sh
bun run format                    # apply Vite+ formatting and lint fixes
bun run check                     # lint, format, types and repo checks
bun run test                      # offline, all workspace packages
```

The original read-only prototype is at commit `cef146a`.
