# Svelte terminal harness

A conversational coding harness for the terminal. Start with a question; ordinary messages stream a reply and keep the conversation in memory. They do **not** open a project file. When you want to change code, select a file and a check. The assistant can then propose an edit, but the harness waits for your decision before writing or running anything.

## Start chatting

From this repository (pnpm 12.11.2 and Bun 1.4.6-canary.1 were used for development):

```sh
pnpm install --frozen-lockfile
pnpm start
```

Try `hello`, then `what did I just ask?`. No target file or check is needed. Live mode uses your Pi Codex login unless `OPENAI_API_KEY` is set for direct API access. Messages use the corresponding subscription or API quota. `OPENAI_MODEL` can override the model for the chosen provider. Chat history starts fresh when you restart.

### Move from chat to an edit

From the prompt, **you** choose the file and the command:

```text
/target src/greet.ts -- bun test tests/greet.test.ts
```

Then ask for a change, e.g. `Change the greeting to include the caller's name.` Selecting a target does not read it or run the check. When the model requests an edit, the harness reads that one file, asks for a proposed replacement, and opens a review. Inspect it, amend it, decline it, or accept it. The terminal reports the actual check command, exit code, and output; a failed check does **not** undo the accepted edit. You can keep chatting afterwards.

The target path and check are relative to the launch workspace. Quote arguments with spaces in `/target`. The check runs as an argv list, **not** as a shell expression. You can also choose the workspace and optionally preselect a target at launch:

```sh
pnpm start --workspace ../my-project
pnpm start --workspace ../my-project src/greet.ts -- bun test tests/greet.test.ts
```

### Try it without a model account

```sh
pnpm start --demo
```

This is a **scripted** chat in a temporary workspace, not a live model. Say `hello`, ask `what did I just ask?`, then type `edit the greeting`. **F3** accepts the fixture proposal and runs a real greeting test in that directory. For a failing check, use **F2** to change the proposed greeting before accepting. The scratch directory is removed on normal exit.

## Terminal controls

| Key | Action |
| --- | --- |
| Enter / Shift+Enter | Send / insert a newline (terminal support varies) |
| F6 | Open the theme selector; choose with arrows and Enter, or cancel with Esc |
| F2 in review | Switch between the diff and full replacement editor |
| Esc in the replacement editor | Discard changes since entering the editor |
| F3 / F4 in review | Accept / decline the replacement |
| PgUp / PgDn | Scroll |
| Ctrl+C | Quit |

Themes can be switched during a session. Pick **Neon Afterglow** in F6 for the [my-pi palette](https://github.com/spences10/my-pi/blob/main/packages/pi-themes/themes/neon-afterglow.json): hot pink headings, laser cyan links, and acid lime inline code. The [theme module](apps/terminal/src/theme.ts) defines semantic tokens used by the transcript, composer, Markdown, edit review and controls. To add a palette, add a `Theme` entry there rather than changing components. The choice lasts until exit.

## Boundaries

| Workspace package | Responsibility |
| --- | --- |
| [`@sth/core`](packages/core/src/index.ts) | Owns conversation history, streamed turn state and routing. An edit request goes through the existing [review/apply/check lifecycle](packages/core/src/harness.ts). No runtime dependencies. |
| [`@sth/model`](packages/model/src/index.ts) | Adapts OpenAI Responses and Pi Codex login to the chat and proposal ports. The model can request an edit to the selected target but cannot select a path, choose a command or run a tool. |
| [`@sth/local`](packages/local/src/index.ts) | Reads and conditionally replaces the selected UTF-8 file. Its [check runner](packages/local/src/check.ts) runs the user's command and captures the exit status and bounded output. |
| [`@sth/terminal`](apps/terminal/src/main.ts) | Wires the adapters and renders the workflow using Svelte and OpenTUI. The components don't access files or talk to providers. |

Live chat sends conversation history and the selected path, if any, to the model. A separate edit proposal request includes the selected file's contents. The project check is **not sandboxed**: it inherits its process environment and runs as your account. Use a trusted project and check command. Pi manages its own login tokens; the app doesn't export them for checks.

The local adapter rejects symlink paths and targets outside the workspace. It compares the current file with the reviewed snapshot immediately before replacing it. That's an optimistic stale-file check, not a lock against concurrent external writers. Declining doesn't write or run a check. There is no automatic fix-and-retry loop or multi-file editing.

The app's [`bunfig.toml`](apps/terminal/bunfig.toml) preloads the OpenTUI adapter; its [`svelte.config.js`](apps/terminal/svelte.config.js) enables Svelte custom rendering. The headless packages need neither Svelte configuration nor a Vite build.

## Verification and history

```sh
pnpm check
pnpm test                      # offline, all four packages
pnpm --filter @sth/core test   # just the headless workflows
```

The original read-only Pi/Markdown prototype is preserved at `cef146a`. Use `git show cef146a:README.md` to inspect it without changing your checkout.
