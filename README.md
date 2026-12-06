# svarness — Svelte + Harness

![svarness: a coding harness built with Svelte, for your terminal and your browser](assets/readme-hero.png)

[![CI](https://img.shields.io/github/actions/workflow/status/spences10/svarness/ci.yml?branch=main&label=CI)](https://github.com/spences10/svarness/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/svarness)](https://www.npmjs.com/package/svarness)
[![npm downloads](https://img.shields.io/npm/dm/svarness)](https://www.npmjs.com/package/svarness)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Built with Bun](https://img.shields.io/badge/built%20with-Bun-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white)](https://svelte.dev)

svarness is a conversational coding harness for the terminal. Ask a
question and get a streaming Markdown reply. Ask about the actual
project, and the model can inspect it with workspace tools. Ask for a
change and the assistant edits or creates files, showing each change
as a diff in the chat. Press Shift+Tab to switch to reviewing each
edit before it is written. Type `/` to browse commands.

## Start chatting

svarness runs on [Bun](https://bun.sh) 1.4.5 or later (it uses
`bun:sqlite`, `Bun.serve` and OpenTUI's native renderer). Run it from
npm in the project you want to work on:

```sh
bunx svarness                # or: bun add -g svarness && svarness
bunx svarness --demo         # the offline guided tour, no account
bunx svarness --help
```

The workspace is the current directory; pass `--workspace DIR` to work
elsewhere.

From source
([github.com/spences10/svarness](https://github.com/spences10/svarness)),
Bun is also the package manager and test runner:

```sh
git clone https://github.com/spences10/svarness.git
cd svarness
bun install --frozen-lockfile
bun run start                # same flags, e.g. bun run start --demo
```

`bun run start` uses the repository root as the workspace. Try
`Read README.md and summarize it in Markdown`, then ask a follow-up.
Live mode works with any provider in pi-ai's catalogue. `/login`
stores an API key, or signs in where the provider offers a sign-in we
support; a provider's API key environment variable (e.g.
`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) also works, for CI and scripts.
`/model` picks the provider and model; `SVARNESS_MODEL=provider/model`
overrides it. `/logout` removes a stored credential. Credentials live
in `$XDG_CONFIG_HOME/svarness/auth.json` (default `~/.config`): the
directory is 0700 and the file 0600, fixed on every start, and a
symlinked or foreign-owned file is refused. Keys are masked as you
type and never shown or logged. Each launch starts a fresh chat;
`/history` reopens a saved one in the same workspace.

### Commands and tools

Type `@` in a chat message to browse workspace files. Type to filter,
use ↑/↓ to highlight a file or folder, then Tab or Enter to insert the
path or open the folder. Esc dismisses the picker without changing the
draft. A mention is a reference: picking it does not read the file, or
send the message.

Type `/` in the composer to filter commands. Tab completes the
highlighted command without running it; Enter chooses it. `/theme`
chooses a palette, `/tools` explains the available tools, `/history`
lists this workspace's saved conversations, and `/new` starts a fresh
one. `/mode` matches Shift+Tab; `/check` sets the check command.

Live chat can call `read`, `list`, `codemode`, `edit_file` and
`write_file`. To run code explicitly **without calling a model**, for
example:

```text
/codemode return (await tools.read({path:'README.md'})).split('\n').filter(line => line.startsWith('#'))
```

Codemode runs model- or user-written JavaScript in a bounded QuickJS
VM, not in Bun's host process. The injected capabilities are
`tools.read({path})` and `tools.list({path:'.'})`. There is no shell,
filesystem write, environment access, or network API in the VM. Reads
follow the [guardrails](#guardrails): any path except the secrets
denylist. Filename checks are **not** secret scanning: only let the
model read files you're comfortable sending to the provider.

For this first version, `read` accepts single-link UTF-8 text files up
to 16 KiB. `list` returns at most 100 visible entries (a truncated
listing is marked). File operations use directory descriptors and fail
closed if the OS doesn't support safe traversal; tested on Linux.
Codemode has a 2-second deadline, 16 MiB VM heap and up to 16 nested
file calls per execution.

### Markdown

Replies are parsed as Penguin-Flavoured Markdown (PFM) by
[`@mdsvex/parse`](https://www.npmjs.com/package/@mdsvex/parse) into
the streaming tree in
[`@svarness/markdown`](packages/markdown/src/index.ts), and drawn by
[`markdown.svelte`](apps/terminal/src/markdown.svelte). The system
prompt asks the model for PFM (`_emphasis_`, `*strong*`, fenced code,
ATX headings, `<https://…>` links). Fenced code is coloured by
[twinkleplop](https://www.npmjs.com/package/@twinkleplop/core) with
the theme's syntax colours; unknown languages stay plain, and while a
block is still streaming only its finished lines are coloured.

Because models write other Markdown dialects, the display rules live
in one place, [`policy.ts`](packages/markdown/src/policy.ts): `**x**`
shows as one bold, `__x__` shows as bold (PFM reads it as nested
emphasis), `*x*` is bold, and `{expr}` in prose shows as written.
Links show their text then the address; bare URLs are not linked.
Diffs keep their own colouring.

### Components in replies

The model can place small live components in a reply with directives.
A leaf is one line, `::name(key=value)`; a container wraps a markdown
body between `:::name(key=value)` and `:::`. Quote values with spaces.
They stream in place, and a container renders while its body is still
arriving. The specs live in
[`@svarness/directives`](packages/directives/src/specs.ts) (no
renderer code); the system prompt is generated from them, and the
terminal maps each name to a Svelte component in
[`apps/terminal/src/directives`](apps/terminal/src/directives). Bad
arguments or an unknown name show `⚠ ::name: <error>` and the body,
never an error.

| Directive                                     | Example                                                     |
| --------------------------------------------- | ----------------------------------------------------------- |
| `:::callout(kind=info\|tip\|warning\|danger)` | `:::callout(kind=tip)` / `Run the tests.` / `:::`           |
| `:::chart(type=bar\|sparkline, title?)`       | `:::chart(type=bar)` / `- core: 14` / `- model: 21` / `:::` |
| `:::tree(title?)`                             | `:::tree` / `- src/` / `  - main.ts` / `:::`                |
| `::progress(value, max=100, label?)`          | `::progress(value=3, max=5, label="Steps")`                 |
| `:::details(summary)`                         | `:::details(summary="Log")` / `Long text.` / `:::`          |
| `::usage(scope=session\|workspace)`           | `::usage(scope=session)`                                    |

A chart body is a two-column markdown table or `label: number` list;
rows that are not numbers are skipped and counted. A tree body is a
nested list, folders end in `/`. Details start collapsed and open on a
left click (local state, not saved). `usage` shows the app's live
totals and re-reads when a turn finishes.

Two directives are internal and not in the prompt: `::change(index=N)`
and `::check`. The conversation appends them to the reply text at the
moment a file change is recorded or a check result arrives, so a diff
or check result appears exactly where it happened and the model's
later text continues after it. A marker counts only if it is a
top-level marker for a change (or check) the message really has, and
only its first occurrence shows; anything the model writes itself
renders as nothing. For persistence and model replay,
`transcript_text` turns each marker into its one-line `_Edited ..._`
or check note, and a resumed session turns the notes back into
markers. History stores each message's changes and check in
`parts_json`; a change whose before and after exceed 256 KiB keeps
only its path and status and shows "diff not saved".

Components only receive data: a spec lists typed arguments and a body,
never code. App data (such as usage) reaches a component through a
Svelte context the app sets, not through imports of stores.

### Images

Drag a screenshot into the terminal, paste its path, or type it
(absolute, `~/`, relative to the workspace, quoted, with escaped
spaces, or a `file://` URL). A `.png`, `.jpg`, `.jpeg`, `.gif` or
`.webp` file that exists, is a regular file, is at most 5 MB and
really is that image type (checked by its first bytes) turns into a
chip, `[Image #1]`, and is listed above the composer as
`[Image #1] name.png · 214 KB`. Backspace right after a chip removes
it. Anything else stays as plain text. On Enter the images go to the
model with your message, so the model must accept images ("This model
does not accept images" otherwise). The model's own file tools follow
the [guardrails](#guardrails).

Sessions keep images up to 1 MB; a larger one is saved by name, type
and size only, and is replayed to the model as
`[image omitted: name]`. The browser twin shows `[Image #n] name`
under a message but cannot attach images. The offline demo answers an
image with its type, size and pixel dimensions.

### Edits

The model changes files with `edit_file` (replace one exact, unique
snippet) or `write_file` (create a file, or rewrite one in full;
missing folders are created). Each write is shown inline as a diff.

- **Auto mode** (default): writes inside the workspace apply
  immediately.
- **Ask mode** (Shift+Tab, `/mode`, or `--ask` at launch): each write
  waits in a review panel. Enter applies it, A applies it and switches
  to auto, E edits the contents first (Ctrl+Enter when done), Esc
  declines. The model is told the outcome and carries on.
- Writes **outside the workspace** always wait in the review panel, in
  either mode and after A, labelled "outside the project". See
  [Guardrails](#guardrails).

### Shell commands

The model runs commands with `run_command` (`bash -c` in the
workspace, no stdin, default timeout 120 s, at most 600 s). They
follow the edit mode: auto runs them, ask shows the exact command,
folder and reason for review (Enter run, A run all, Esc decline). The
**Shell review** setting (F2) can review every command instead, except
plain commands on a short allowlist. Secret-looking environment
variables are removed; SSH and GPG agent sockets are kept. Details:
[docs/shell.md](docs/shell.md).

### Guardrails

The safety boundary is a policy in its own module,
[`guardrails.ts`](packages/local/src/guardrails.ts). Edit it, or pass
another policy to `create_workspace_tools`, to change it. The rules:

1. **Reads** (`read`, `list`, codemode, views, the `file` widget): any
   path, relative to the workspace, absolute, or `~/…`, except the
   secrets denylist. `read ~/Downloads/some.csv` works.
2. **Writes inside the workspace** follow the edit mode (auto or ask).
3. **Writes outside the workspace** always go through review, even in
   auto mode, so a prompt injection cannot write there unseen. The
   **Outside writes** setting (F2) can make them follow the edit mode
   instead.
4. **Denylisted paths** are never read, listed or written. Listings
   hide them.

**These rules do not constrain shell commands.** A command the model
runs with `run_command` can read any file you can, denylisted ones
included, and write anywhere. Use ask mode or Shell review: Always
review to see each command first.

The denylist is checked against the path as named (after `~`, `.` and
`..`) and against its real path after symlinks, so a harmless name
that links to a secret and a secret name that links to a harmless file
are both refused. Hard-linked files (more than one link) are refused,
since a second name can point at a secret, except reads where both the
path as named and the real path are inside a `node_modules` folder
(package managers hard-link from their store). The denylist still
applies there, and writes never go through a hard link. Files are
opened by walking directory descriptors without following symlinks, so
swapping a folder for a symlink after the check fails rather than
redirecting the open. A write is resolved once (symlinks followed,
path made workspace-relative or absolute), reviewed on that path, then
written by that path with the same no-follow walk. The whole real path
is matched, the folders above the workspace included, so launching
inside a denied folder (such as `~/.ssh`) exposes nothing.

Each entry is a glob for one path component, or for consecutive
components when it contains `/`; a leading `/` anchors it at the
filesystem root. `*` matches any characters within a component and `?`
one. Matching ignores case. There is no implicit suffix: `secrets`
denies a folder or file named exactly `secrets`, not `src/secrets.ts`
or `secrets-app/`; variants are listed explicitly (`.env.*`,
`id_rsa*`). The default denylist:

```text
.git .git-credentials .ssh .gnupg .password-store keyrings
.aws .azure gcloud .kube kubeconfig .docker .config/gh .terraform.d
.vault-token
.env .env.* *.env .envrc .direnv .npmrc .pypirc .netrc _netrc .pgpass
.my.cnf .htpasswd auth.json credentials credentials.json
credentials.toml .secret .secrets secrets
id_rsa* id_dsa* id_ecdsa* id_ed25519*
*.EXT *.EXT~ *.EXT.bak *.EXT.old *.EXT.orig *.EXT.backup *.EXT.save
*.EXT.tmp   for EXT in pem key keytab ppk p8 pfx p12 jks keystore
            kdbx tfstate
.*_history .mozilla .config/google-chrome .config/chromium
/proc /dev
```

`.env.example`, `.env.sample` and `.env.template` are always allowed.

Add entries with the **Secrets denylist** setting (F2), comma
separated, for example `*.sqlite, notes/private`. `!name` removes a
default: `!.git` lets the model read `.git`. Changes apply on the next
tool call.

Writes are compare-and-swap: if the file changed on disk since the
model's snapshot, nothing is written and the model is told to re-read.
Esc while a reply is running stops it and declines any pending edit.

To run a check after every turn that changed files:

```text
/check bun test
```

or at launch:

```sh
bunx svarness --workspace ../my-project -- bun test
```

The check runs as an argv list in the workspace, **not** as a shell
expression. Quote arguments with spaces. `/check` with no arguments
clears it. A failing check does not undo the edits.

### Undo, rewind and branch

Every applied change records its path, the text before (none if the
file was created) and the text after, on the reply that made it, and
history keeps them, so this also works after resuming a session.

- `/undo` (or Ctrl+Z with an empty composer) reverts the file changes
  of the latest turn that has any. Run it again to go back another
  turn. The conversation text stays; its changes show as `Reverted`,
  and the next request tells the model they were reverted.
- `/rewind` (or Esc twice with an empty composer) lists turns, newest
  first. Choose one with ↑/↓, then Enter to rewind the conversation
  and the files of that turn and later ones, `c` for the conversation
  only (files stay as they are), or `b` to branch. Rewinding puts the
  turn's message back in the composer. The usage of the dropped turns
  is forgotten.
- A branch is a new saved session holding the messages before that
  turn; the original session is untouched and no files change.
  `/history` shows it as `↳ title (from turn N)` under its parent and
  marks the session you are in.

Reverting is compare-and-swap, newest change first: a file is put back
only if it still holds what the change wrote (a created file is
deleted only if unchanged). A file you edited since is skipped and
reported, for example
`Reverted 2 changes · 1 skipped: greet.ts changed since`. Changes
whose diff was too large to save cannot be reverted. Undo and rewind
wait for an idle session.

### Live widgets

A widget is a tool result that stays reactive. The model starts one
with `watch`; it shows in the reply as
`● live · file greet.ts · updated 3s ago` and keeps updating as its
source changes. The model can read the current value with
`read_widget` instead of running a tool again, move it out of the
reply with `pin`, and stop it with `unwatch`. You can pin one yourself
with `/watch`, or move one out of a reply with `/pin <id>`.

Pinned widgets stay visible while the conversation scrolls. On a
terminal at least 110 columns wide they stack in a column on the
right; on a narrower one they are a compact strip above the composer
(three rows, then `+N more pinned`). The browser twin shows them in a
fixed panel at the top right. A widget a reply started stays in that
reply until it is pinned.

| Source       | Arguments | Shows                                                                  |
| ------------ | --------- | ---------------------------------------------------------------------- |
| `file`       | `path`    | The file, re-read on change (100 ms debounce), "missing" if it is gone |
| `git_status` | none      | Branch and changed files, refreshed on workspace changes (300 ms)      |
| `check`      | none      | Your configured check, re-run on workspace changes (500 ms)            |
| `usage`      | `scope`   | Session or workspace totals, refreshed after each turn                 |

Commands: `/watch <source> [key=value …]` (for example
`/watch file greet.ts`; the widget is pinned, not in a reply),
`/pin <id>`, `/widgets` lists live widgets and `/unwatch <id>` stops
and unpins one. Click the `×` on a pinned widget (terminal or browser)
or press `Ctrl+X` to unpin the newest pin; `/unwatch` with no id does
the same. An unpinned widget has stopped; a reply that held it shows
it ended.

Safety and limits:

- No model-supplied commands. `git_status` runs one fixed `git status`
  with no shell, and `check` only runs the command you set with
  `/check`. If none is set the widget says so.
- `file` reads through the same path as `read`, with the same
  [guardrails](#guardrails); only workspace files are watched for
  changes. Denylisted names never appear in `git_status`.
- Output is bounded: the text the model reads is at most 16 KiB,
  `file` shows 200 lines (the terminal draws the first 40), `check`
  keeps the last 40 lines. Changes under `.git` (except `HEAD` and
  `index`) and `node_modules` do not trigger refreshes. A check that
  writes into the workspace will re-trigger itself.
- A new change aborts a running check, and only one check runs at a
  time.
- Widgets stop when you start a new session, resume one, rewind past
  them, or quit. A resumed session shows a reply's widgets as
  `● ended` with their last value. Pinned widgets are saved with the
  session: resuming it starts them again, pinned, from their source
  and arguments.

### Model-written views

A view is a small layout the model writes for one reply. It calls
`create_view` with a `name`, a `script` and a `template`. The script
runs in the codemode sandbox and returns JSON, which becomes `data`.
The template is a restricted Svelte fragment that lays `data` out with
the shared components. The view shows in the reply where the call
happened. Step 10 of the offline tour (`svarness --demo`) builds one.

Allowed in a template
([`validate.ts`](packages/views/src/validate.ts)):

| Construct    | Allowed                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Components   | `Box`, `Text`, `Span`, `Link`, `Callout`, `Chart`, `Tree`, `Progress`, each with a fixed prop list                                                             |
| Nesting      | `Box` holds `Box`, `Text` and the other components; `Text` holds text, `Span`, `Link`; `Span` and `Link` hold text; the other components hold nothing          |
| Blocks       | `{#if}`, `{:else if}`, `{:else}`, `{#each list as item, i (key)}` and `{:else}`; each over arrays only, first 200 items, at most 2 deep                        |
| Expressions  | `data`, names bound by `{#each}`, literals, template strings, arithmetic, comparison, `&&` `\|\|` `??`, `?:`, `!`, `typeof`, arrays and plain objects          |
| Member reads | `a.b`, `a?.b`, `a[0]`, `a["key"]`, `a[i]` where `i` is an `{#each}` index                                                                                      |
| Calls        | Only `x.m(...)` with `m` in `toFixed`, `toUpperCase`, `toLowerCase`, `trim`, `slice`, `join`, `includes`, `startsWith`, `endsWith`, `padStart`, `padEnd`, `at` |
| Limits       | 8 KiB template, 32 levels deep; `padStart`/`padEnd` width is a number literal up to 200; `join` takes no argument or a string literal                          |

Refused: `<script>`, `<style>`, `<svelte:*>`, lowercase HTML or
OpenTUI elements, comments, `{@html}`, `{@render}`, `{@const}`,
`{@debug}`, `{@attach}`, `{#await}`, `{#key}`, `{#snippet}`, every
directive (`on:`, `bind:`, `use:`, `class:`, `style:`, `transition:`,
`animate:`, `let:`), spread attributes, props starting with `on`,
functions and arrow functions, `new`, assignment, update, sequence,
`this`, tagged templates, regular expressions, free function calls,
`delete`, `void`, `in`, `instanceof`, and the property names
`constructor`, `prototype`, `caller`, `callee`, `arguments` and
anything starting with `__`.

Safety model:

- The script has the codemode limits (2-second deadline, 16 MiB heap,
  16 file calls, read-only). Its return value must be JSON of at most
  64 KiB. The script is not kept.
- The template is validated before the script runs. A rejected
  template runs nothing and stores nothing; the model gets the errors
  and can try again.
- To render, the terminal validates the template again, wraps it in a
  fixed `<script>` (imports, `let { data } = $props()`), and checks
  that the result parses back to exactly that script plus a valid
  template. Every `{#each}` list goes through a guard that returns an
  array of at most 200 items. `Link` checks at render time that its
  `href` is an http(s) URL. The component is compiled with
  `opentui-svelte`'s compiler, its imports are replaced by lookups in
  the modules the app already runs
  ([`link_view`](packages/views/src/link.ts)), so a view shares the
  app's Svelte runtime and imports nothing from disk. It is written to
  `${XDG_STATE_HOME:-~/.local/state}/svarness/views/<hash>.js` and
  imported, cached by hash.
- A template can only read `data` and call the pure methods above. It
  cannot reach globals, prototypes or the wrapper's names. A render
  error shows as a one-line warning in the reply.
- Limits make a view bounded, not cheap: a view can still draw up to
  200 × 200 rows.
- Saved sessions keep each view's name, template and data. The model
  sees `_View "name" (template + data recorded)_` in its place.
- The browser twin draws each view in its own sandboxed iframe, on top
  of the same validation (see Browser twin below).

### Browser twin

`/web` starts a local web page that mirrors this session next to the
terminal and prints its link. The terminal process stays the single
source of truth: the page only shows the conversation and calls the
same methods the terminal does. Open the link on the same machine.

Security model:

- The server listens on `127.0.0.1` only, on a random port.
- Every request needs a random 32-byte token. The link carries it for
  the first page load; after that it lives in an `HttpOnly`,
  `SameSite=Strict` cookie. A new `/web` after a restart has a new
  token.
- Requests whose `Host` is not `127.0.0.1:<port>` or
  `localhost:<port>` get 403 (DNS rebinding). There are no CORS
  headers. `POST` needs the token, `Content-Type: application/json`,
  and a same-origin `Origin` if one is sent.
- Actions are a fixed list, strictly validated. The page cannot read
  or write files or run commands except through those actions.
- The server stops when you exit the terminal.

Views in the page ([`views.ts`](apps/web/src/views.ts),
[`frame/`](apps/web/src/frame)):

- `GET /views/<sha256>.js` and `.html` need the token like every
  route. The hash is the template's SHA-256. Only a template in the
  current conversation (and without a recorded error) is found;
  anything else is 404, so the route is not a general compiler. The
  template is validated again before every build; a refused one is 422
  and nothing is compiled.
- The build wraps the template exactly as the terminal does
  (`component_source`), compiles it for the DOM and links it like the
  terminal does. The script is the frame runtime
  ([`frame/runtime.ts`](apps/web/src/frame/runtime.ts): the Svelte
  runtime, `@svarness/ui` and the page's primitives, built once)
  followed by the view, with no imports. Bundles are cached by hash,
  at most 32.
- The `.html` document holds the bundle inline (`</script` and `<!--`
  written as `\x3C`) and a CSP, sent as a header and a meta tag:
  `default-src 'none'; script-src 'sha256-<that script>'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`,
  plus `frame-ancestors 'self'; sandbox allow-scripts` in the header.
  No fetch, images, fonts, frames or forms; only that one script runs.
- The page loads it in `<iframe sandbox="allow-scripts">`, without
  `allow-same-origin`, so the frame has an opaque origin: it cannot
  read the page, its cookie or storage, or call the server with the
  token. Without `allow-popups`, a view's links do not open.
- The page's own CSP adds only `frame-src 'self'`. The frame is served
  from the server rather than `srcdoc` because a `srcdoc` document
  inherits the page's CSP, which blocks inline scripts.
- postMessage contract: the page sends
  `{ type: 'render', data, theme_vars }` after each load and when the
  data or theme changes; the frame accepts it only from its parent,
  and keeps only `--name` variables with plain colour values. The
  frame sends `{ type: 'size', height }` on render and on resize; the
  page accepts it only from that iframe's window and clamps the height
  to 0..4000 px.
- If the bundle cannot be fetched or is refused, the reply shows a
  one-line warning, as the terminal does.

From the browser you can read the transcript (Markdown, highlighted
code, directives, diffs, checks, live widgets and views), send
messages (Enter sends, Shift+Enter adds a line), stop a reply, toggle
auto/ask mode, undo the last turn's changes, and review a pending
change with Apply, Apply all, Edit or Decline. `#/usage` shows session
and workspace totals and a chart of tool time. The page follows the
terminal's theme.

### Try it without a model account

```sh
bunx svarness --demo        # from source: bun run start --demo
```

This is a guided tour in a temporary workspace with a scripted model.
Only the model is simulated: files, edits, the check, widgets, views,
the context sidecar and storage are real. It opens with a welcome that
lists the steps. Type a step number, its phrase, or `next`; `tour`
lists them again.

| Step | Phrase                | Shows                                                                                                                   |
| ---- | --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1    | `show me components`  | Markdown, a highlighted code block, callout, chart, tree, progress, details and live `::usage`; the jump-to-bottom pill |
| 2    | `watch the greeting`  | Live widgets on `greet.ts` (and `git_status` when git is installed), left in the reply with a `pin` control             |
| 3    | `pin the widgets`     | The model pins two widgets; a third waits for Ctrl+P. Pinned column or strip, `/pin`, Ctrl+X, several pins              |
| 4    | `show your thinking`  | Streams reasoning: the Thinking block, its timer, click to expand, Ctrl+T                                               |
| 5    | `fix the greeting`    | An edit in auto mode with an inline diff and the real `bun test` check                                                  |
| 6    | `review an edit`      | Switches to ask mode and proposes two edits for the review panel (Enter / A / E / Esc)                                  |
| 7    | `undo`                | `/undo` (Ctrl+Z), `/rewind` (Esc Esc) and branching; try undoing step 6                                                 |
| 8    | `attach an image`     | How to attach `images/sample.png` by path, and `/rewind` bringing its chip back                                         |
| 9    | `context sidecar`     | Reads a 40 KB+ `CHANGELOG.md` into the sidecar, then `context_search`                                                   |
| 10   | `make a view`         | A model-written view: a sandboxed script over the workspace and a template                                              |
| 11   | `outside the project` | Reads a file outside the project, an outside write sent to review in any mode, and a refused `.env`                     |
| 12   | `run a command`       | `run_command` runs `git status --short` (or `ls`); the command block, and review in ask mode                            |
| 13   | `browser twin`        | What `/web` offers; the demo does not start it                                                                          |
| 14   | `usage`               | The per-reply usage line, `/usage` and `::usage(scope=workspace)`                                                       |
| 15   | `use a real model`    | How to leave the demo: `/login`, `/model` and the Thinking setting (F2)                                                 |

Each step ends with what to try and what comes next. Older phrases
still work: `make a file`, `what is in the readme`. Replies report
scripted usage, so the usage line and `/usage` have numbers. The
scratch directory is removed on normal exit.

## Terminal controls

| Key                          | Action                                                                    |
| ---------------------------- | ------------------------------------------------------------------------- |
| Enter / Shift+Enter          | Send / insert a newline (terminal support varies)                         |
| `@` / `/`                    | Browse workspace files / slash commands                                   |
| Tab in the composer picker   | Complete the highlighted file or command without sending                  |
| Shift+Tab                    | Toggle auto-apply / ask before each edit                                  |
| ↑ / ↓ in the composer        | Recall earlier prompts (this session, then earlier ones in the workspace) |
| Backspace after `[Image #n]` | Remove that image attachment                                              |
| Esc while replying           | Stop the turn                                                             |
| Ctrl+Z (empty composer)      | Undo the last turn's file changes (`/undo`)                               |
| Esc Esc (empty composer)     | Open the rewind panel (`/rewind`): Enter / c / b / Esc                    |
| Enter / A / E / Esc          | In review: apply / apply all from now / edit contents / decline           |
| F2 or `/settings`            | Open settings                                                             |
| `/model`                     | Pick a provider/model from those with credentials                         |
| `/login` / `/logout`         | Store an API key or sign in; remove a stored credential                   |
| F6 or `/theme`               | Open the theme selector; choose with arrows and Enter, or cancel with Esc |
| PgUp / PgDn                  | Scroll                                                                    |
| Ctrl+C                       | Quit                                                                      |

Themes can be switched during a session. Pick **Neon Afterglow** in
`/theme` for the
[my-pi palette](https://github.com/spences10/my-pi/blob/main/packages/pi-themes/themes/neon-afterglow.json):
hot pink headings, laser cyan links, and acid lime inline code. The
[theme module](apps/terminal/src/theme.ts) defines semantic tokens
used by the transcript, composer, Markdown, diffs and controls. To add
a palette, add a `Theme` entry there rather than changing components.
Your choice is saved for the next launch.

### Local settings and history

The terminal stores settings and history with Bun’s built-in
`bun:sqlite`. By default the database lives at
`${XDG_STATE_HOME:-~/.local/state}/svarness/state.db`. Set
`SVARNESS_DB_PATH` to use a different file, or `:memory:` for an
ephemeral run. Settings are global except the check command; history
is workspace-specific, and the offline demo has its own session list.
Completed conversation text is stored locally, **not encrypted**: if a
reply quotes a file, that quote is part of the saved transcript. Each
turn's file changes and check result are saved as a one-line note
(paths and exit code, not diffs). Raw tool payloads, pending reviews
and credentials are not recorded.

Open `/history` to browse the 100 most recently updated sessions in
this workspace. Type a word from a question **or an answer** to search
older sessions, even if their titles don’t match. Choose a result to
resume it; opening the picker or searching does not run a model or
restore a pending review.

There is one database. Each storage package owns its own tables in
`packages/<module>/src/schema.sql`:
[`settings`](packages/settings/src/schema.sql),
[`history`](packages/history/src/schema.sql) (sessions, ordered turns
and messages with their file changes and check result, and a full-text
index of message text for history search),
[`telemetry`](packages/telemetry/src/schema.sql) and
[`context`](packages/context/src/schema.sql). The
[`@svarness/sqlite`](packages/sqlite/src/index.ts) `apply_schema` runs
each file once and records its version in the `schema_versions` table.
A module's `schema.sql` is always the full current schema, used for
new databases. To change a table, bump the module's version, edit
`schema.sql`, and add an ordered migration (`{ version, sql }`) that
upgrades from the version before it; `apply_schema` runs the missing
ones in one transaction and records the new version, so existing
`state.db` files keep their data.
[History](packages/history/src/migrations.ts) shows where to list
them. A test should check that a migrated database has the same
`sqlite_schema` as a new one. A missing step fails with a message
naming it. A database written by a newer svarness is refused; upgrade
svarness. Data that fits in an existing JSON column (such as image
attachments in `parts_json`) needs no migration. Conversation tables
store history, not tool output.

#### Telemetry

The database also records model and tool usage, as numbers only. Per
model request: provider, model, token counts (input, output, cache
read and write), cost, start and end time, and stop reason; a failed
request is recorded with a generic error. Per tool call: tool name,
start and end time, an error flag and the size of the result in bytes.
Prompts, replies, tool arguments, tool output and provider error text
are not recorded. `/usage` shows totals and the most-used tools for
the current session and for the workspace; each finished reply also
shows a one-line summary. Records are keyed by workspace, session and
turn number, with no foreign keys to history; when a save rewrites
earlier messages, the records of the discarded turns are deleted.

#### Context sidecar

When a tool result is larger than 16 KiB, the full output is stored in
the same database (`context_sources`, `context_chunks` and a full-text
index) instead of failing. The model gets a receipt (source id, size,
chunk count) and the first 2 KiB, and can call
`context_search {query}` and `context_get {id, from?, to?}` to read
the parts it needs; `context_get` returns at most 16 KiB per call. The
stored output is not encrypted, stays on this machine, is scoped to
the workspace and session, and is deleted after 7 days (checked at
launch). The `read` tool now accepts files up to 1 MiB so large files
reach the sidecar. Turn it off with the Context sidecar setting (F2);
with it off, oversized output is an error as before.

### Settings

F2 or `/settings` opens the settings panel: ↑/↓ to move, ←/→ to change
a choice, Enter to edit text or open a list, Esc to close. Changes
save immediately.

| Setting          | Values                          | Notes                                                              |
| ---------------- | ------------------------------- | ------------------------------------------------------------------ |
| Theme            | any built-in palette            | Also F6 / `/theme`.                                                |
| Edit mode        | Auto-apply, Ask first           | Default for new launches; Shift+Tab is session-only.               |
| Check command    | argv, e.g. `bun test`           | Per workspace. Same as `/check`.                                   |
| Inline diff      | 6, 12, 24 lines, Full           | Diff lines shown per edit in the transcript.                       |
| Context sidecar  | On, Off                         | Store oversized tool output locally for search. Default On.        |
| Provider         | any pi-ai provider              | Blank uses the first with credentials.                             |
| Model            | that provider's model           | Tool-capable models only; `SVARNESS_MODEL` wins.                   |
| Thinking         | Off … Max                       | Shown for reasoning models; only the levels they accept.           |
| Secrets denylist | entries, comma separated        | Added to the [default denylist](#guardrails); `!name` removes one. |
| Outside writes   | Always review, Follow edit mode | Writes outside the workspace. Default Always review.               |
| Shell review     | Follow edit mode, Always review | Commands the model runs. Default Follow edit mode.                 |
| Shell allowlist  | first words, comma separated    | Run unreviewed under Always review; `!entry` removes a default.    |
| Hidden env vars  | name globs, comma separated     | Removed from commands' environment; `!entry` removes a default.    |

## Boundaries

| Workspace package                                          | Responsibility                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@svarness/core`](packages/core/src/index.ts)             | The [`Conversation`](packages/core/src/conversation.svelte.ts) class: transcript, streaming, auto/ask mode, pending review, edit semantics and the post-turn check. State is Svelte 5 runes, so components read it directly. Depends only on `svelte`.                                                                                 |
| [`@svarness/markdown`](packages/markdown/src/index.ts)     | `MarkdownDocument`: a streaming PFM tree whose nodes are updated in place (Svelte runes), the display policy for model-style Markdown, and `PFM_PROMPT`. Renderer-agnostic; depends on `svelte` and `@mdsvex/parse`.                                                                                                                   |
| [`@svarness/model`](packages/model/src/index.ts)           | Adapts pi's model runtime (any pi-ai provider, svarness's own credential file) to `ChatModel`, and adds `PFM_PROMPT` from `@svarness/markdown` to the system prompt. Runs the tool loop: read/list/codemode, plus `edit_file`/`write_file`, which go through the conversation (and its mode) rather than touching disk.                |
| [`@svarness/local`](packages/local/src/index.ts)           | [Read/list and the writer](packages/local/src/workspace-tools.ts) under the [guardrails policy](packages/local/src/guardrails.ts), [QuickJS codemode](packages/local/src/codemode.ts) (read-only; the writer is never passed in), the [check runner](packages/local/src/check.ts) and the [shell runner](packages/local/src/shell.ts). |
| [`@svarness/sqlite`](packages/sqlite/src/index.ts)         | Opens the database (path, pragmas) and applies versioned per-module schemas. No module-specific code.                                                                                                                                                                                                                                  |
| [`@svarness/settings`](packages/settings/src/index.ts)     | Key/value settings table.                                                                                                                                                                                                                                                                                                              |
| [`@svarness/directives`](packages/directives/src/index.ts) | Renderer-agnostic specs, validation and prompt for the components a reply can contain.                                                                                                                                                                                                                                                 |
| [`@svarness/history`](packages/history/src/index.ts)       | Completed chat sessions, with search.                                                                                                                                                                                                                                                                                                  |
| [`@svarness/telemetry`](packages/telemetry/src/index.ts)   | Model request and tool call records and usage totals.                                                                                                                                                                                                                                                                                  |
| [`@svarness/context`](packages/context/src/index.ts)       | Searchable sidecar for oversized tool output.                                                                                                                                                                                                                                                                                          |
| [`svarness`](apps/terminal/src/main.ts)                    | Wires the adapters and renders the workflow using Svelte and OpenTUI, including the Markdown and code components and syntax highlighting. The components don't access files or talk to providers.                                                                                                                                      |

Both renderers of a session draw from two shared packages:

- [`@svarness/view`](packages/view/src/index.ts): plain TypeScript
  with no Svelte components, OpenTUI or DOM. Highlighting tokens, the
  line diff (`@svarness/view/diff`, Node only), number/money/duration
  text, the usage line, chart and tree shaping, widget tones, and the
  themes.
- [`@svarness/ui`](packages/ui/src/primitives.ts): Svelte components
  written only against `Box`, `Text`, `Span`, `Link` and `Markdown`,
  which each app supplies with `set_primitives()` (OpenTUI elements in
  [the terminal](apps/terminal/src/primitives/index.ts), styled DOM
  elements in [the page](apps/web/src/client/primitives/index.ts)).
  Sizes are terminal cells: 1 cell is `1ch` across and `1lh` down on
  the page. Shared so far: `callout`, `chart`, `tree`, `progress`,
  `details` and `usage`; `change`, `check`, `widget` and Markdown stay
  per app. `usage` reads totals through `set_directive_data()`;
  `details` keeps its open state and toggles through `Box`'s
  `onclick`.

Live chat sends conversation history and tool results to the model. In
auto mode the model can change any workspace file not on the denylist
without asking; use ask mode for workspaces you don't want edited
unsupervised. Writes outside the workspace always ask. The check is
**not sandboxed**: it inherits the process environment and runs as
your account. Use a trusted project and check command. Pi manages its
own login tokens; the app doesn't export them for checks.

The writer walks pinned directory descriptors, rejects symlinks, hard
links and denylisted names, and re-reads the file immediately before
replacing it. That's an optimistic stale-file check, not a lock
against concurrent external writers.

The app's [`bunfig.toml`](apps/terminal/bunfig.toml) preloads the
OpenTUI adapter; its
[`svelte.config.js`](apps/terminal/svelte.config.js) enables Svelte
custom rendering. `@svarness/core` tests compile its rune module with
a small [preload](packages/core/svelte-preload.ts).

The published package has no preload: `bun run build`
([build.ts](apps/terminal/build.ts)) bundles the app and every
`@svarness/*` package into `apps/terminal/dist/` with `.svelte` files
precompiled, and prebuilds the browser client and view frame runtime.
Svelte, `opentui-svelte` and the pi packages stay dependencies. See
[docs/releases.md](docs/releases.md) for publishing.

## Verification and history

```sh
bun run format                    # apply Vite+ formatting and lint fixes
bun run lint                      # check with Vite+ without changing files
bun run check                     # Vite+, TypeScript and Svelte checks
bun run test                      # offline, all workspace packages
bun run --filter @svarness/core test   # just the headless workflows
```

The original read-only Pi/Markdown prototype is preserved at
`cef146a`. Use `git show cef146a:README.md` to inspect it without
changing your checkout.
