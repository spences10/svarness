# Svelte terminal harness

A conversational coding harness for the terminal. Ask a question and
get a streaming Markdown reply. Ask about the actual project, and the
model can inspect it using read-only workspace tools. Type `/` to
browse commands. Ask directly for a new file; the assistant proposes a
path and contents for you to review before writing.

## Start chatting

Bun is the package manager, runtime, and test runner. From this
repository:

```sh
bun install --frozen-lockfile
bun run start
```

Try `Read README.md and summarize it in Markdown`, then ask a
follow-up. No edit target or check is needed to inspect the workspace.
Live mode uses your Pi Codex login unless `OPENAI_API_KEY` is set for
direct API access. Messages use the corresponding subscription or API
quota. `OPENAI_MODEL` can override the model for the chosen provider.
Each launch starts a fresh chat; `/history` reopens a saved one in the
same workspace.

### Commands and tools

Type `@` in a chat message to browse workspace files. Type to filter,
use ↑/↓ to highlight a file or folder, then Tab or Enter to insert the
path or open the folder. Esc dismisses the picker without changing the
draft. A mention is a reference: picking it does not read the file,
send the message, or change the edit target.

Type `/` in the composer to filter commands. Tab completes the
highlighted command without running it; Enter chooses it. `/theme`
chooses a palette, `/tools` explains the available tools, `/history`
lists this workspace's saved conversations, and `/new` starts a fresh
one. A new or resumed session does not restore an edit authorization.
During review, `/` also offers `/amend`, `/approve`, and `/decline`;
the function keys still work.

Live chat can request `read`, `list`, or `codemode`. To run code
explicitly **without calling a model**, for example:

```text
/codemode return (await tools.read({path:'README.md'})).split('\n').filter(line => line.startsWith('#'))
```

Codemode runs model- or user-written JavaScript in a bounded QuickJS
VM, not in Bun's host process. The injected capabilities are
`tools.read({path})` and `tools.list({path:'.'})`. There is no shell,
filesystem write, environment access, or network API in the VM. Reads
are scoped to the launch workspace. Symlinks, parent traversal, and
common credential filenames are rejected; filename checks are **not**
secret scanning. Only use workspaces whose readable files you're
comfortable sending to the provider.

For this first version, `read` accepts single-link UTF-8 text files up
to 16 KiB. `list` returns at most 100 visible entries (a truncated
listing is marked). File operations use directory descriptors and fail
closed if the OS doesn't support safe traversal; tested on Linux.
Codemode has a 2-second deadline, 16 MiB VM heap and up to 16 nested
file calls per execution.

### Create a file from chat

Say `Make a file in the root of the project`, or specify a name and
contents. Review the proposed filename and contents, then approve,
amend, or decline. No command or edit target is required. Creation
never overwrites an existing file and does not run a project check.

### Replace an existing file and run a check

For this workflow, choose the file and the command:

```text
/target src/greet.ts -- bun test tests/greet.test.ts
```

Then ask for a change, e.g.
`Change the greeting to include the caller's name.` Selecting a target
does not read it or run the check. When the model requests an edit,
the harness reads that one file, asks for a proposed replacement, and
opens a review. Inspect it, amend it, decline it, or accept it. The
terminal reports the actual check command, exit code, and output; a
failed check does **not** undo the accepted edit. You can keep
chatting afterwards.

The target path and check are relative to the launch workspace. Quote
arguments with spaces in `/target`. The check runs as an argv list,
**not** as a shell expression. You can also choose the workspace and
optionally preselect a target at launch:

```sh
bun run start --workspace ../my-project
bun run start --workspace ../my-project src/greet.ts -- bun test tests/greet.test.ts
```

### Try it without a model account

```sh
bun run start --demo
```

This is a **scripted** chat in a temporary workspace, not a live
model. Say `hello`, ask about the fixture README, or type
`edit the greeting`. Choose `/approve` during review to apply the
fixture proposal and run a real greeting test in that directory. For a
failing check, use `/amend` to change the proposed greeting, then
Ctrl+Enter to preview it before approving. The scratch directory is
removed on normal exit.

## Terminal controls

| Key                           | Action                                                                    |
| ----------------------------- | ------------------------------------------------------------------------- |
| Enter / Shift+Enter           | Send / insert a newline (terminal support varies)                         |
| `@` / `/`                     | Browse workspace files / slash commands                                   |
| Tab in the composer picker    | Complete the highlighted file or command without sending                  |
| F6 or `/theme`                | Open the theme selector; choose with arrows and Enter, or cancel with Esc |
| F2 in review                  | Switch between the diff and full replacement editor                       |
| Esc in the replacement editor | Discard changes since entering the editor                                 |
| F3 / F4 in review             | Accept / decline the replacement                                          |
| PgUp / PgDn                   | Scroll                                                                    |
| Ctrl+C                        | Quit                                                                      |

Themes can be switched during a session. Pick **Neon Afterglow** in
`/theme` for the
[my-pi palette](https://github.com/spences10/my-pi/blob/main/packages/pi-themes/themes/neon-afterglow.json):
hot pink headings, laser cyan links, and acid lime inline code. The
[theme module](apps/terminal/src/theme.ts) defines semantic tokens
used by the transcript, composer, Markdown, edit review and controls.
To add a palette, add a `Theme` entry there rather than changing
components. Your choice is saved for the next launch.

### Local settings and history

The terminal stores settings and history with Bun’s built-in
`bun:sqlite`. By default the database lives at
`${XDG_STATE_HOME:-~/.local/state}/svelte-terminal-harness/history.db`.
Set `STH_DB_PATH` to use a different file, or `:memory:` for an
ephemeral run. The theme is global, history is workspace-specific, and
the offline demo has its own session list. Completed conversation text
is stored locally, **not encrypted**: if a reply quotes a file, that
quote is part of the saved transcript. Raw tool payloads, unfinished
approvals, and credentials are not separately recorded.

Open `/history` to browse the 100 most recently updated sessions in
this workspace. Type a word from a question **or an answer** to search
older sessions, even if their titles don’t match. Choose a result to
resume it; opening the picker or searching does not run a model or
restore an edit target.

The storage schema is versioned. Version 1 keeps session metadata,
ordered turns, and ordered messages separately. A full-text index of
message text powers history search. On first open, the app migrates an
existing transcript database in one transaction, preserving session
IDs, workspace, title, last-update time, message order, and theme. It
does not invent timestamps or usage for historical turns. These tables
store conversation history, not execution traces or tool output.

The [numbered SQL files](packages/storage/src/migrations) define the
schema. The [migration runner](packages/storage/src/schema.ts) uses
SQLite’s `PRAGMA user_version` and applies the SQL and any data
backfill in the same transaction. For future schema changes, add the
next numbered migration and upgrade step rather than editing a
released migration.

## Boundaries

| Workspace package                               | Responsibility                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`@sth/core`](packages/core/src/index.ts)       | Owns conversation history, streamed turn state and routing. An edit request goes through the existing [review/apply/check lifecycle](packages/core/src/harness.ts). No runtime dependencies.                                                                                                                                               |
| [`@sth/model`](packages/model/src/index.ts)     | Adapts OpenAI Responses and Pi Codex login to the chat and proposal ports. The model can inspect files, propose a new file, or request a replacement for a selected existing file. It cannot write directly or select a project check.                                                                                                     |
| [`@sth/local`](packages/local/src/index.ts)     | Provides [scoped read/list](packages/local/src/workspace-tools.ts) and [QuickJS codemode](packages/local/src/codemode.ts). Separately, its edit adapter reads and conditionally replaces the selected UTF-8 file. Its [check runner](packages/local/src/check.ts) runs the user's command and captures the exit status and bounded output. |
| [`@sth/storage`](packages/storage/src/index.ts) | SQLite settings and completed chat history; no UI or model dependencies.                                                                                                                                                                                                                                                                   |
| [`@sth/terminal`](apps/terminal/src/main.ts)    | Wires the adapters and renders the workflow using Svelte and OpenTUI. The components don't access files or talk to providers.                                                                                                                                                                                                              |

Live chat sends conversation history, tool results, and the selected
edit path (if any) to the model. A separate edit proposal request
includes the selected file's contents. The project check is **not
sandboxed**: it inherits its process environment and runs as your
account. Use a trusted project and check command. Pi manages its own
login tokens; the app doesn't export them for checks.

The local adapter rejects symlink paths and targets outside the
workspace. It compares the current file with the reviewed snapshot
immediately before replacing it. That's an optimistic stale-file
check, not a lock against concurrent external writers. Declining
doesn't write or run a check. There is no automatic fix-and-retry loop
or multi-file editing.

The app's [`bunfig.toml`](apps/terminal/bunfig.toml) preloads the
OpenTUI adapter; its
[`svelte.config.js`](apps/terminal/svelte.config.js) enables Svelte
custom rendering. The headless packages need neither Svelte
configuration nor a Vite build.

## Verification and history

```sh
bun run format                    # apply Vite+ formatting and lint fixes
bun run lint                      # check with Vite+ without changing files
bun run check                     # Vite+, TypeScript and Svelte checks
bun run test                      # offline, all workspace packages
bun run --filter @sth/core test   # just the headless workflows
```

The original read-only Pi/Markdown prototype is preserved at
`cef146a`. Use `git show cef146a:README.md` to inspect it without
changing your checkout.
