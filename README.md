# svarness — Svelte + Harness

![svarness: a coding harness built with Svelte, for your terminal and your browser](assets/readme-hero.png)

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
a command for live output or an edited file for its diff. It runs in
the terminal, with a browser twin for the same session. Type `/` to
browse commands.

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
- `@` mentions of workspace files and folders:
  [mentions](docs/mentions.md).
- Streaming Markdown with components (callouts, charts, trees,
  progress, details): [components](docs/components.md).
- Image attachments: [images](docs/images.md).
- File edits the model makes, applied at once as diffs:
  [file edits](docs/file-edits.md).
- Shell commands the model can run: [shell](docs/shell.md).
- Your own extensions: themes, tools, and handlers that can block or
  rewrite a tool call:
  [extensions](docs/extensions.md#your-own-extensions).
- A command run after every turn that changed files:
  [check](docs/check.md).
- Undo, rewind and branch:
  [undo-rewind-branch](docs/undo-rewind-branch.md).
- [Context window per model](docs/settings.md#context-and-compaction)
  in F2.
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
npx svarness --demo        # from source: pnpm run start --demo
```

A guided tour in a temporary workspace with a scripted model. Only the
model is simulated: files, edits, the check, widgets, views, the
context sidecar and storage are real. It opens with a welcome that
lists the steps; type a step's phrase, its number or `next`. Steps are
defined in
[packages/app/src/demo/tour.ts](packages/app/src/demo/tour.ts).

## Reference

- Keys: [docs/keys.md](docs/keys.md)
- Commands: [docs/commands.md](docs/commands.md)
- Settings (F2), including Reduce motion and the prompt switches in
  both the terminal and browser, personal role and themes:
  [docs/settings.md](docs/settings.md)
- Shell: [docs/shell.md](docs/shell.md)
- All pages: [docs/](docs/)

## Safety

Live chat sends conversation history and tool results to the model.
svarness does not restrict the model's tools: they read and write any
path your account can and run commands as you
([shell](docs/shell.md)). To add a restriction, write an extension
([extensions](docs/extensions.md#your-own-extensions)). The check
command is not sandboxed: it inherits the process environment and runs
as your account, so use a trusted project and check command.

## Layout

Workspace packages live in [`packages/`](packages) and the apps in
[`apps/terminal`](apps/terminal) and [`apps/web`](apps/web). Package
boundaries are enforced by `pnpm run check`; see
[AGENTS.md](AGENTS.md). The published package is built by
[build.ts](apps/terminal/build.ts); see
[docs/releases.md](docs/releases.md) for publishing. Terminal
extensions such as /talk each live in a folder; see
[docs/extensions.md](docs/extensions.md).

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
