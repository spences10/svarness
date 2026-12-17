---
title: Settings (F2) and themes
description: The settings panel, its fields and the theme selector.
---

# Settings

F2 or `/settings` opens the panel. Rows sit under section headings:
Model, Approvals, Turns and agents, Context and compaction, Requests
and caching, Observability log, Storage, Shell, Sandboxes and servers,
Appearance and [Extensions](#extensions). Up / Down move, Left / Right
change a choice, Enter edits text, Esc closes. The sections start
folded, and one is open at a time: on a heading, Enter or Left / Right
folds or unfolds its section, unfolding one folds the one that was
open, and PageUp / PageDown jump to the previous or next heading; a
click on a heading folds it too. The rows of a section come and go a
row at a time. The open section stays open until the app exits. Typing
filters the rows by label across all sections, folded ones and the
Approvals and Sandbox fields included, without headings (Space types a
space; Esc clears the filter first). The Approvals section holds the
prompt settings listed below as rows. Choices save immediately. The
Sandbox row opens a panel of the sandbox fields (Sandbox providers to
Sandbox probe below), titled Settings · Sandbox, with each image's
probe result; Esc goes back. The MCP servers row opens Settings · MCP
servers: each server with its state and tool count; Enter or Left /
Right turns it on or off and saves `enabled` in the file that supplied
the active entry or override (see [MCP](mcp.md)). Fields:
[packages/app/src/settings/settings.svelte.ts](../packages/app/src/settings/settings.svelte.ts),
sections:
[packages/app/src/settings/sections.ts](../packages/app/src/settings/sections.ts).

**Personal role** opens `$XDG_CONFIG_HOME/svarness/role.md` (default:
`~/.config/svarness/role.md`). If missing, the editor shows the
default role. Ctrl+S creates or saves the file; Esc leaves it
unchanged. You can also ask the session agent to change your role. It
uses the normal file tools. Each new turn reads the file; deleting it
or leaving it blank restores the default. Only the Role section
changes, not tool guidance or project instructions. See
[role-file.ts](../packages/model/src/role-file.ts).

### Model

Provider, Model and Thinking apply to the current session. Select
_Save as default_ and press Enter to use all three for new sessions.
This runs the same save as [`/model default`](providers.md) in
[session-model.svelte.ts](../packages/app/src/settings/session-model.svelte.ts).
Personal role is shared.

| Setting  | Values                                           | Default      | Notes                                                                                  |
| -------- | ------------------------------------------------ | ------------ | -------------------------------------------------------------------------------------- |
| Provider | any pi-ai provider                               | first set up | Blank uses the first with credentials (see providers)                                  |
| Model    | that provider's model                            | choose one   | Tool-capable models only; see [overrides](providers.md#use-an-environment-key-instead) |
| Thinking | Off, Minimal, Low, Medium, High, Extra high, Max | Off          | Only levels the model accepts (see thinking)                                           |

### Approvals

F2 → Approvals controls which prompts can pause a turn. Choices save
immediately.

| Prompt                                               | Switch                                  |
| ---------------------------------------------------- | --------------------------------------- |
| Pull request or merge question for a finished branch | Finished branch: Keep the branch        |
| Project trust question                               | Project trust: Always or Never          |
| Clean-up panel for left-over sandboxes at start      | Left-over sandbox prompt: Do not prompt |

| Setting                  | Values                                  | Default                | Notes                                                                                                                                                   |
| ------------------------ | --------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finished branch          | Pull request, else ask; Keep the branch | Pull request, else ask | Approvals: what happens when an agent finishes with a branch. See [landing a branch](agents.md#landing-a-branch).                                       |
| Project trust            | Ask, Always, Never                      | Ask                    | Whether the folder may load extensions or add MCP servers. A saved [trust](trust.md) decision wins.                                                     |
| Questions from the model | Ask me, Do not ask                      | Ask me                 | The shipped tool appears under [Extensions](#extensions) as On / Off.                                                                                   |
| Left-over sandbox prompt | Prompt, Do not prompt                   | Prompt                 | Approvals: the panel at start for sandboxes this workspace left behind. Off leaves them until `/sandbox clean`. See [sandboxes](sandboxes.md#clean-up). |

### Turns and agents

| Setting                | Values                      | Default       | Notes                                                                                     |
| ---------------------- | --------------------------- | ------------- | ----------------------------------------------------------------------------------------- |
| Agents at once         | 1, 2, 4, 8 agents           | 4 agents      | Agents started with `agent_spawn` that run at once; the rest queue (see agents)           |
| Agent messages         | All together, One at a time | All together  | Messages from agents delivered together at the next tool step or one per step (see queue) |
| Queue delivery         | One at a time, All together | One at a time | After a reply, send one message per turn or join them. Ctrl+Enter sends them together.    |
| Next-prompt suggestion | On, Off                     | Off           | One extra request per turn for a prompt Tab takes                                         |
| Name sessions          | On, Off                     | On            | One extra request per session to name it from its first exchange; a `/name` name is kept  |

### Context and compaction

Context window is saved per provider and model. On the next request,
Pi uses it to budget the reply. The meter and automatic compaction use
that request's window. Blank restores the default: 872,000 tokens for
[`openai-codex/gpt-6.3-astra`](https://developers.openai.com/codex/models),
Pi's catalogue value otherwise. A larger window can cost more and does
not raise the provider's limit.

| Setting               | Values                                             | Default            | Notes                                                                                          |
| --------------------- | -------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------- |
| Context window        | Positive whole number of tokens, or blank to reset | Model default      | Input and reply budget for the selected provider and model                                     |
| Compact automatically | 16k left (default), 32k left, 64k left, Off        | 16k left (default) | Compact once fewer tokens of the window are left; one extra request each time (see compaction) |
| Keep when compacting  | 20k kept (default), 10k kept, 40k kept, 80k kept   | 20k kept (default) | Recent tokens a compaction leaves unsummarised; the latest turn always stays (see compaction)  |
| Context sidecar       | On, Off                                            | On                 | Store oversized tool output for search                                                         |
| Project context       | On, Off                                            | On                 | Send this workspace's AGENTS.md and skills to the model; see skills                            |

### Requests and caching

| Setting          | Values                                              | Default                    | Notes                                                                                                                                        |
| ---------------- | --------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Prompt cache     | 5 minutes (Pi default), 1 hour, Off                 | 5 minutes (Pi default)     | How long the provider keeps the start of each request for cheaper reads; every request sends the session id as the cache key (see providers) |
| Request timeout  | Pi default, 1, 2, 5, 10, 30 minutes                 | Pi default                 | How long to wait for the provider to answer a model request; Pi default is the provider client's own (10 minutes for OpenAI and Anthropic)   |
| Request retries  | Pi default, None, 1, 4, 8                           | Pi default                 | Retries by the provider client on network, rate-limit and server errors; Pi default is the client's own (2 for OpenAI and Anthropic)         |
| Max reply length | Pi default (model's limit), 4k, 8k, 16k, 32k tokens | Pi default (model's limit) | Most tokens in one reply, thinking included; never above the model's limit                                                                   |
| HTTP proxy       | http:// or https:// URL                             | none                       | Model requests go through it; blank uses `HTTP_PROXY` and `HTTPS_PROXY`; a password in the URL is saved with the settings                    |
| Block images     | On, Off                                             | Off                        | Send no images to the model; each becomes a note (see images)                                                                                |
| Resize images    | On, Off                                             | Off                        | Shrink images to fit 2000 by 2000 pixels before sending, as Pi's `images.autoResize` does (see images)                                       |

### Observability log

| Setting          | Values                                 | Default | Notes                                                                                            |
| ---------------- | -------------------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| Keep events for  | 7, 14, 30, 90, 180, 365 days, No limit | 14 days | Older events and eval run labels are deleted at startup; No limit keeps them (see observability) |
| Most events kept | 10,000, 100,000, 500,000, 1,000,000    | 100,000 | Only the newest this many events are kept (see observability)                                    |

### Storage

| Setting            | Values                         | Default | Notes                                                                                                                                                                                             |
| ------------------ | ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database file      | An absolute path               | default | Saved as `database_path` in `config.json` beside `auth.json`, not in the database. The row shows the path in use and its source; a change applies from `/reload` or the next start (see sessions) |
| Keep sessions for  | 30, 90, 180, 365 days, Forever | Forever | Sessions not saved for this long are deleted at startup, with their turns, messages and usage rows; Forever deletes nothing (see sessions)                                                        |
| Keep undo data for | 7, 30, 90, 180 days, Forever   | Forever | The file contents a turn kept for `/undo` and diffs are dropped from sessions not saved for this long; the session stays (see sessions)                                                           |

### Shell

| Setting         | Values                      | Default | Notes                                                      |
| --------------- | --------------------------- | ------- | ---------------------------------------------------------- |
| Hidden env vars | name globs, comma separated | none    | Matching variables are omitted from local commands (shell) |

### Sandboxes and servers

The Sandbox row opens these; the MCP servers row is described above.

| Setting              | Values                                              | Default                        | Notes                                                                                        |
| -------------------- | --------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------- |
| Sandbox providers    | provider ids, comma separated                       | all with a key                 | Providers agents may run in (see sandboxes)                                                  |
| Sandbox images       | `provider=name`, comma separated; repeat a provider | none: Docker Cloud not offered | Images or snapshots per provider; the probe checks for git and tar (see sandboxes)           |
| Sandbox size         | Provider default, 1, 2, 4, 8 CPUs (2 GiB each)      | Provider default               | Providers with a size; Daytona uses its snapshot's                                           |
| Sandbox network      | Open, None, Allowed sites                           | Open                           | A provider that cannot keep it is not offered (see sandboxes)                                |
| Sandbox sites        | domains, comma separated                            | none                           | With Allowed sites                                                                           |
| Sandboxes at once    | No cap, 1, 2, 4, 8 sandboxes                        | No cap                         | Across providers; No cap leaves it to Agents at once; each is billed while it runs           |
| Sandbox longest life | Provider default, 1 hour, 4 hours, 24 hours         | Provider default               | Stopped this long after it opens; files stay until deleted (see sandboxes)                   |
| Sandbox probe        | Off, On change, Daily, Weekly                       | On change                      | When to probe the listed images for what they have; `/sandbox probe` now (see sandboxes)     |
| Sandbox user files   | On, Off                                             | Off                            | Copy your skills and instruction files outside the repository into a sandbox (see sandboxes) |

### Appearance

| Setting       | Values                             | Default  | Notes                                                                                                                               |
| ------------- | ---------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Theme         | built-in and personal palettes     | Midnight | Also F6 / `/theme`                                                                                                                  |
| Git status    | Accent, Muted, Plain, Off          | Accent   | Branch and [Git counts](sessions.md#saved-sessions) on the composer border. Plain uses the normal text colour.                      |
| Git diff      | Off, Colour, Accent, Muted, Plain  | Off      | Tracked lines added and removed since `HEAD`, e.g. `+296 -89`. Colour uses the theme’s addition and deletion colours.               |
| Activity      | Compact, Expanded                  | Compact  | Compact folds diffs and saved check output. Commands, reads and skills remain. Click Diagnostics for the [per-file report](lsp.md). |
| Status badges | Solid, Padded, Soft, Quiet         | Solid    | Preview the style on the selected value. Applies to [inline statuses](components.md#inline-directives) in all replies.              |
| Inline diff   | 6, 12, 24 lines, Full              | 12 lines | Diff lines per edit in the transcript, and lines of your own message shown before it folds                                          |
| Widget width  | 42, 60, 72, 90 cols                | 60 cols  | Preferred width of the terminal column for [pinned widgets](widgets.md#pinned-widgets) and the live trace.                          |
| Reduce motion | Off, On                            | Off      | Skip animations without changing the saved Splash or Title spinner choices.                                                         |
| Splash        | On, No animation, Off              | On       | The svarness sign and start-up facts in an empty conversation; while On, the mouse over the sign pushes its characters aside        |
| Tab title     | On, Off                            | On       | Terminal tab title: state, session name, project (see below)                                                                        |
| Title spinner | ◔ ◑ ◕, ⠋ ⠙ ⠹, / - \\, No animation | ◔ ◑ ◕    | The tab title's glyph while working                                                                                                 |
| Spinner speed | 250ms, 500ms, 1s                   | 1s       | Time per spinner frame                                                                                                              |

Reduce motion makes settings sections, file previews and transcript
rows open and close immediately. It keeps the splash still and shows
`●` while working. Off restores the individual choices.

Request timeout, Request retries, Max reply length and HTTP proxy
apply to every model request: replies, agents' replies, suggestions,
names and compaction summaries. A side request keeps its own short
reply length
([request-options.ts](../packages/model/src/request-options.ts)).

The tab title is `<glyph> <session name> - <project>`. The glyph is
the spinner while the model or a command runs, `◉` while an `ask_user`
question or another question waits for you, and `○` when idle
([packages/presentation/src/tab-title.ts](../packages/presentation/src/tab-title.ts)).
The terminal sets it with OSC 0
([apps/terminal/src/tab-title.svelte.ts](../apps/terminal/src/tab-title.svelte.ts))
and clears it on exit or when turned off.

Sign-in and credentials: see providers; sandbox keys: see sandboxes.
Built-in themes are defined in
[theme.ts](../packages/presentation/src/theme.ts); `/theme` or F6
lists them: the app takes each theme as you move to it, Enter or a
click keeps it and Esc goes back to the one before. The choice is
saved. The splash's icon is lit in the theme's colours (Neon
Afterglow's are the icon's own); on a light theme its glow is the
colour soaked into what is round it, since light does not show there.
A scroll box's bar shares the palette: the thumb is `muted` and the
track the colour of the box it scrolls, instead of OpenTUI's greys
([packages/app/src/scroll-bar.ts](../packages/app/src/scroll-bar.ts)).
The next-prompt suggestion is also `/suggest on` and `/suggest off`.

If the terminal reports its background colour, svarness uses OSC 11 to
match it to the active theme, including previews, and restores the
original colour on exit. This also colours the padding in terminals
that paint it with the background
([terminal-background.svelte.ts](../apps/terminal/src/terminal-background.svelte.ts)).

All [built-in themes](../packages/presentation/src/theme.ts) italicise
keywords and comments and show function names in bold. The terminal
emulator controls its own font and ligatures.

### Extensions

In a live session, F2 → Extensions lists bundled switches,
[extension files](custom-extensions.md#turn-extensions-on-or-off) and
[installed package entries](custom-extensions.md#install-an-npm-extension).
All default to On. Left / Right changes a switch. A `*` means the
change is saved but pending: run `/reload` or restart. Off skips
startup, including the extension's commands and tools. `/extensions`
shows both the current and pending states.

| Switch                                  | Controls                                                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Agents                                  | [Background agents](agents.md), `/agents` and [messages between sessions](sessions.md#messages-between-live-sessions) |
| [Questions from the model](ask-user.md) | `ask_user` only. Applies without `/reload`.                                                                           |
| Collaboration                           | [Rooms](agents.md#rooms) and [@ mentions](mentions.md) for live sessions and agents                                   |
| Language servers                        | [Code navigation and diagnostics](lsp.md), including checks after edits                                               |
| MCP                                     | [Server connections](mcp.md), tools and `/mcp`                                                                        |
| Sandboxes                               | [Remote workspaces](sandboxes.md) and `/sandbox`                                                                      |
| Talk                                    | [Voice input](talk.md), `/talk` and hold-Space                                                                        |
| Workflows                               | [Replay and advice tools](workflows.md) and `/eval`                                                                   |

The shipped Questions from the model extension uses the saved
`ask_user` choice on the next turn. Trust and other prompts still use
the question panel.

Source:
[switches](../packages/app/src/settings/extension-settings.svelte.ts),
[rows](../packages/app/src/settings/rows.ts) and
[startup](../apps/terminal/src/extensions/index.ts).

### Personal themes

Ask the harness to make a
[theme extension](custom-extensions.md#register-a-theme), then run
`/reload` in the terminal and choose its name in `/theme`. If the
saved theme is unavailable, the terminal displays `Midnight`.
