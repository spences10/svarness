# Svelte terminal harness

A small coding harness with a Svelte terminal UI. Pick a file and a project check. Describe one change, review the proposed diff, amend or decline it, or accept it and see what the check actually reports. **The harness owns this workflow**; Pi's coding-agent runtime is not involved.

## Try it offline

From this repository, with pnpm and Bun installed (tested with pnpm 12.11.2 and Bun 1.4.6-canary.1):

```sh
pnpm install --frozen-lockfile
pnpm start
```

Type `Greet the caller by name` and hit **Enter**. Demo mode supplies the same fixture proposal for any instruction. Everything after that is real: **F3 Accept** writes `greet.ts` in a temporary directory, runs `bun test greet.test.ts` there, and shows the exit code and captured output. Try **F2 Edit**, change the greeting to something else, preview it with **F2**, then accept: the check should fail. No model or credentials are needed. The scratch directory is removed on normal exit.

| Key | Action |
| --- | --- |
| Enter / Shift+Enter | Submit an instruction / insert a newline (terminal support varies) |
| F2 | Switch between the full replacement editor and its diff |
| Esc in the editor | Discard changes since entering the editor |
| F3 / F4 in review | Accept the displayed replacement / decline it |
| PgUp / PgDn | Scroll the review or result |
| Ctrl+C | Quit |

Review actions are also clickable. A failed check does **not** undo an accepted edit. You can start another turn on the updated file.

## Use a live proposer

With an existing OpenAI Codex login in Pi (or `OPENAI_API_KEY` for direct API access), run from the repository root:

```sh
pnpm start packages/local/src/check.ts -- pnpm check
# Or point at a different project:
pnpm start --workspace ../my-project src/greet.ts -- bun test tests/greet.test.ts
```

The part after `--` is **your check command and its arguments**, run in the chosen workspace, not a model-generated shell string. If `OPENAI_API_KEY` is set, requests use the direct API (`gpt-4.1-mini` by default). Otherwise the adapter uses Pi's stored OpenAI Codex login and its configured default Codex model, or `gpt-6.2-sol` if no Codex default is selected. `OPENAI_MODEL` can override the model within the chosen provider. Pi manages its own tokens; the harness does not copy them to `.env` or pass them to the check. Both routes send the selected file's full contents, its supplied path and your instruction to OpenAI and use the corresponding API or subscription quota. `pnpm start --help` prints usage without starting the TUI.

## What owns what?

| pnpm workspace package | Responsibility |
| --- | --- |
| [`@sth/core`](packages/core/src/harness.ts) | Owns turn state and decisions: read → propose → review → apply → check. Exposes [typed ports](packages/core/src/contracts.ts) and a state subscription. No runtime dependencies. |
| [`@sth/model`](packages/model/src/index.ts) | Talks to OpenAI through `@earendil-works/pi-ai` and validates exactly one structured proposal. It returns replacement text and a summary; it cannot choose a target or execute a tool. |
| [`@sth/local`](packages/local/src/index.ts) | Reads and replaces the selected UTF-8 file. Its [check runner](packages/local/src/check.ts) runs the configured argv and captures exit status and a bounded output tail. |
| [`@sth/terminal`](apps/terminal/src/main.ts) | Wires the adapters together. The Svelte [screen](apps/terminal/src/App.svelte) and [review component](apps/terminal/src/Review.svelte) observe the same harness as headless tests and send it decisions; they neither write files nor invoke models. |

For example, another model adapter only needs to implement `Model.propose`. A different UI subscribes to `Harness` and calls `approve` or `decline`; stale-file handling and checks still happen in the same place. A different terminal renderer changes the app, not the workflow. There is no plugin registry or shared mutable application singleton.

OpenTUI is the current terminal backend, not part of the harness protocol. The app's [`bunfig.toml`](apps/terminal/bunfig.toml) preloads the Svelte adapter; it reads the app's [`svelte.config.js`](apps/terminal/svelte.config.js) to enable [Svelte custom rendering](https://svelte.dev/docs/svelte/custom-renderers). No Vite build is required. The core, model and local packages have no Svelte compiler configuration.

## Boundaries of this version

- One instruction, one existing text file, one proposed replacement, one explicit human decision. The model never runs a shell. There's no saved conversation, autonomous retry loop, or multi-file editing.
- Declining runs no check and writes nothing. Applying re-reads the file against the reviewed contents and uses a same-directory rename, retaining normal permission bits. A stale or deleted file is not intentionally overwritten. This is an optimistic check, **not** a filesystem lock against a concurrent writer between the final read and rename.
- Symlink paths and targets outside the workspace are rejected. This is **not a sandbox**: an accepted check runs as your account, inherits its environment, and may execute the code you just approved. Review the change and use a trusted check command.
- On exit the harness aborts an active model request or running check. A write already in progress is not rolled back. Completed checks show process evidence, not a model's assessment of correctness.

## Checks and history

```sh
pnpm check                    # TypeScript for packages; Svelte diagnostics for the app
pnpm test                     # offline tests across all four packages
pnpm --filter @sth/core test  # just the headless turn lifecycle
```

Tests include amended approvals, decline, stale files, duplicate decisions, cancellation, real writes and failing subprocesses, model response validation, and keyboard interaction through OpenTUI's test renderer. The default demo exercises the assembled system without contacting a provider.

The original read-only Pi integration and Markdown/replay experiment is preserved in Git at **`cef146a`**. To inspect it without touching this checkout: `git show cef146a:README.md`.
