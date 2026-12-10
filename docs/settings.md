---
title: Settings (F2) and themes
description: The settings panel, its fields and the theme selector.
---

# Settings

F2 or `/settings` opens the panel. Rows sit under section headings:
Model, Approvals, Turns and agents, Context and compaction, Requests
and caching, Shell and secrets, Sandboxes and MCP, Appearance (the
tables below). Up / Down move, Left / Right change a choice, Enter
edits text, Esc closes. On a heading, Enter or Left / Right folds or
unfolds its section, and PageUp / PageDown jump to the previous or
next heading; a click on a heading folds it too. Folds last until the
app exits. Typing filters the rows by label across all sections,
folded ones and the Approvals and Sandbox fields included, without
headings (Space types a space; Esc clears the filter first). The
Approvals section holds the review settings listed below as rows.
Choices save immediately; Outside writes in Auto is written straight
to your user guardrails file, with no review, because you chose it.
The Sandbox row opens a panel of the sandbox fields (Sandbox providers
to Sandbox probe below), titled Settings · Sandbox, with each image's
probe result; Esc goes back. The MCP servers row opens Settings · MCP
servers: each server with its state and tool count; Enter or Left /
Right turns it on or off and saves `enabled` in the `mcp.json` that
defines it (see mcp). On the browser twin F2 opens the Approvals
settings, the one section it has; the other settings live in the
terminal. Fields:
[apps/terminal/src/settings.svelte.ts](../apps/terminal/src/settings.svelte.ts),
sections:
[apps/terminal/src/settings-sections.ts](../apps/terminal/src/settings-sections.ts).

**Personal role** opens `$XDG_CONFIG_HOME/svarness/role.md` (default:
`~/.config/svarness/role.md`). If missing, the editor shows the
default role. Ctrl+S creates or saves the file; Esc leaves it
unchanged. You can also ask the session agent to change your role from
either screen. It uses the normal file tools and their review policy.
Each new turn reads the file; deleting it or leaving it blank restores
the default. Only the Role section changes, not tool guidance or
project instructions. See
[role-file.ts](../packages/model/src/role-file.ts).

### Model

The Personal role row (below) is also in this section.

| Setting  | Values                                           | Default      | Notes                                                 |
| -------- | ------------------------------------------------ | ------------ | ----------------------------------------------------- |
| Provider | any pi-ai provider                               | first set up | Blank uses the first with credentials (see providers) |
| Model    | that provider's model                            | choose one   | Tool-capable models only; `SVARNESS_MODEL` wins       |
| Thinking | Off, Minimal, Low, Medium, High, Extra high, Max | Off          | Only levels the model accepts (see thinking)          |

### Approvals

The rows of the Approvals section in F2 (the browser twin shows them
on its own page). Choices save immediately, Outside writes in Auto
included: it is written to the `review_outside` key of your user
guardrails file at once. Only changes the model makes to a policy file
are reviewed.

Every prompt that can pause a turn has a switch here (also on the
browser twin), so agents are not held up while you are away. A prompt
you chose, such as Ask mode, stays until you change that choice.

| Prompt                                               | Switch                                       |
| ---------------------------------------------------- | -------------------------------------------- |
| Edit review (Enter, A, E, Esc)                       | Edit mode: Auto-apply                        |
| Edit review for a write outside the workspace        | Outside writes in Auto: Apply without asking |
| Command review                                       | Shell review, and Edit mode: Auto-apply      |
| MCP and extension tool call review                   | Tool call review: Run without asking         |
| Pull request or merge question for a finished branch | Finished branch: Keep the branch             |
| "Continue?" at the tool round limit                  | Tool rounds per turn: Off                    |
| Project trust question                               | Project trust: Always or Never               |
| `ask_user` question from the model                   | Questions from the model: Do not ask         |
| Clean-up panel for left-over sandboxes at start      | Left-over sandbox prompt: Do not prompt      |

Changes to the guardrails policy files are always reviewed, and a
project policy that requires review of outside writes locks that
switch. An agent in a sandbox is not reviewed per action (see
sandboxes). Reviews already waiting stay until decided.

| Setting                  | Values                                              | Default                | Notes                                                                                                                                                   |
| ------------------------ | --------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edit mode                | Auto-apply, Ask first                               | Auto-apply             | Default for new launches; Shift+Tab is session-only                                                                                                     |
| Outside writes in Auto   | Review first, Apply without asking                  | Review first           | Approvals: uses the user policy's `review_outside`. Ask still reviews each write; a project can require review. See [guardrails](guardrails.md).        |
| Shell review             | Follow edit mode, Always review, Review destructive | Follow edit mode       | See shell                                                                                                                                               |
| Finished branch          | Pull request, else ask; Keep the branch             | Pull request, else ask | Approvals: what happens when an agent finishes with a branch. See [landing a branch](agents.md#landing-a-branch).                                       |
| Tool rounds per turn     | 25, 50, 100, 250, 500 rounds, Off                   | 100 rounds             | Approvals: tool rounds before a turn pauses to ask "Continue?"; see queue. Off never pauses                                                             |
| Tool call review         | Follow edit mode, Run without asking                | Follow edit mode       | Approvals: MCP and other extension tool calls in Ask mode; tools that only read never wait. See [mcp](mcp.md#review).                                   |
| Project trust            | Ask, Always, Never                                  | Ask                    | Approvals: whether a folder may start its own MCP servers; a saved `/trust` decision wins; see trust                                                    |
| Questions from the model | Ask me, Do not ask                                  | Ask me                 | Approvals: off, the model is not offered `ask_user`. See [ask-user](ask-user.md).                                                                       |
| Left-over sandbox prompt | Prompt, Do not prompt                               | Prompt                 | Approvals: the panel at start for sandboxes this workspace left behind. Off leaves them until `/sandbox clean`. See [sandboxes](sandboxes.md#clean-up). |

### Turns and agents

| Setting                | Values                      | Default       | Notes                                                                                      |
| ---------------------- | --------------------------- | ------------- | ------------------------------------------------------------------------------------------ |
| Agents at once         | 1, 2, 4, 8 agents           | 4 agents      | Agents started with `agent_spawn` that run at once; the rest queue (see agents)            |
| Steering delivery      | All together, One at a time | All together  | Ctrl+Enter messages joined into one at the next tool step, or the oldest alone (see queue) |
| Queue delivery         | One at a time, All together | One at a time | Enter messages sent one per turn, or every one waiting joined into one (see queue)         |
| Check command          | argv, e.g. `pnpm test`      | none          | Per workspace; same as `/check`                                                            |
| Next-prompt suggestion | On, Off                     | Off           | One extra request per turn for a prompt Tab takes                                          |
| Name sessions          | On, Off                     | On            | One extra request per session to name it from its first exchange; a `/name` name is kept   |

### Context and compaction

| Setting               | Values                                              | Default               | Notes                                                                                          |
| --------------------- | --------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------- |
| Compact automatically | 16k left (Pi default), 32k left, 64k left, Off      | 16k left (Pi default) | Compact once fewer tokens of the window are left; one extra request each time (see compaction) |
| Keep when compacting  | 20k kept (Pi default), 10k kept, 40k kept, 80k kept | 20k kept (Pi default) | Recent tokens a compaction leaves unsummarised; the latest turn always stays (see compaction)  |
| Context sidecar       | On, Off                                             | On                    | Store oversized tool output for search                                                         |
| Project context       | On, Off                                             | On                    | Send this workspace's AGENTS.md and skills to the model; see skills                            |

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

### Shell and secrets

| Setting         | Values                       | Default       | Notes                                                              |
| --------------- | ---------------------------- | ------------- | ------------------------------------------------------------------ |
| Shell allowlist | first words, comma separated | defaults only | Unreviewed with Always review; `!entry` removes a default (shell)  |
| Hidden env vars | name globs, comma separated  | defaults only | Removed before a command runs; `!entry` removes a default (shell)  |
| Mask secrets    | On, Off                      | On            | Masks likely secrets in tool output for the model (see guardrails) |

### Sandboxes and MCP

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

| Setting       | Values                             | Default  | Notes                                                                                                                              |
| ------------- | ---------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Theme         | built-in palettes                  | Midnight | Also F6 / `/theme`                                                                                                                 |
| Inline diff   | 6, 12, 24 lines, Full              | 12 lines | Diff lines per edit in the transcript, and lines of your own message shown before it folds (the twin folds at 40, with no setting) |
| Splash        | On, No animation, Off              | On       | The svarness sign and start-up facts in an empty conversation                                                                      |
| Tab title     | On, Off                            | On       | Terminal and browser tab title: state, session name, project (see below)                                                           |
| Title spinner | ◔ ◑ ◕, ⠋ ⠙ ⠹, / - \\, No animation | ◔ ◑ ◕    | The tab title's glyph while working                                                                                                |
| Spinner speed | 250ms, 500ms, 1s                   | 1s       | Time per spinner frame                                                                                                             |

Request timeout, Request retries, Max reply length and HTTP proxy
apply to every model request: replies, agents' replies, suggestions,
names and compaction summaries. A side request keeps its own short
reply length
([request-options.ts](../packages/model/src/request-options.ts)). The
terminal and the browser twin share them; only the terminal has the
panel.

The secrets denylist and the review of writes outside the workspace
are set in the guardrails policy files, not here (see guardrails).
Values saved by an earlier Secrets denylist or Outside writes field
are moved into the user policy file at startup
([apps/terminal/src/policy-settings.ts](../apps/terminal/src/policy-settings.ts)).

The tab title is `<glyph> <session name> - <project>`. The glyph is
the spinner while the model or a command runs, `◉` while a review, an
`ask_user` question or the tool round limit waits for you, and `○`
when idle
([packages/view/src/tab-title.ts](../packages/view/src/tab-title.ts)).
The terminal sets it with OSC 0
([apps/terminal/src/tab-title.svelte.ts](../apps/terminal/src/tab-title.svelte.ts))
and clears it on exit or when turned off; the browser twin sets the
page title.

Sign-in and credentials: see providers; sandbox keys: see sandboxes.
Themes are defined in [packages/view](../packages/view/src/index.ts);
`/theme` or F6 picks one, Esc cancels. The choice is saved. A scroll
box's bar shares the palette: the thumb is `muted` and the track the
colour of the box it scrolls, instead of OpenTUI's greys
([apps/terminal/src/scroll-bar.ts](../apps/terminal/src/scroll-bar.ts)).
The next-prompt suggestion is also `/suggest on` and `/suggest off`.
