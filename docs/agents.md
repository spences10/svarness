---
title: Agents and the team mailbox
description:
  The model starts agents that work in the background, and hears back
  from them through the team's mailbox.
---

# Agents

The model in a live session (the coordinator) can start agents with
`agent_spawn`. Each agent is a second conversation in the same
process, built from the session's tools and settings
([packages/team/src/agent-options.ts](../packages/team/src/agent-options.ts)).
Agents run in the background and report through the team's mailbox.
The tools come from the agents extension
([apps/terminal/src/extensions/agents/](../apps/terminal/src/extensions/agents/index.ts));
the offline demo has none.

## Tools for the coordinator

Defined in
[packages/team/src/tools.ts](../packages/team/src/tools.ts).

| Tool          | Arguments                                                     | What it does                                                                             |
| ------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `agent_spawn` | `name`, `task`, `model?`, `thinking?`, `tools?`, `workspace?` | Starts an agent and returns at once. It queues past Agents at once (F2, default 4).      |
| `agent_send`  | `to`, `message`                                               | A running agent gets the message after its current tool call; an idle one starts a turn. |
| `agent_wait`  | `names?`, `timeout_seconds?` (default 300, ≤3600)             | Returns the next results and questions from those agents, or empty at the timeout.       |
| `agent_stop`  | `name`                                                        | Ends the agent's turn, or takes it out of the queue.                                     |
| `agent_read`  | `id`                                                          | The full text of a mailbox message.                                                      |

- `model` is `provider/model`, or a model id of the current provider,
  of a provider you are signed in to (`/login` or an environment key).
  `thinking` is a level from [thinking](thinking.md). Unset, they
  follow the Provider, Model and Thinking settings
  ([packages/app/src/agent/team-models.ts](../packages/app/src/agent/team-models.ts)).
  `SVARNESS_MODEL` overrides both, as it does for the coordinator.
- `workspace` is where the agent works. The schema lists only the
  places this session has:
  - `here` (default): this checkout.
  - `worktree`: a git worktree of its own on branch `agents/<name>`,
    opened with this checkout's shell settings
    ([packages/local/src/workspace-ports.ts](../packages/local/src/workspace-ports.ts)).
  - a sandbox provider id, e.g. `daytona`: its tools run in a sandbox
    at that provider ([sandboxes](sandboxes.md)). Only providers that
    are ready (a key, allowed in Sandbox providers, able to keep the
    Sandbox network setting) are listed. The parameter describes when
    to choose one and what stays on the host. With none ready, no
    provider is offered.
- The spawn result always says where the agent works:
  `on this machine, in this checkout`,
  `in a worktree, on branch agents/<name>`, or
  `in a <provider> sandbox`, with the reason to pick one and where its
  changes come back. Silence would let a sandbox that was not opened
  read as one.
- An agent in a worktree or sandbox reads, writes and runs commands
  there, not in this checkout, and has no extension tools other than
  `post` and `agent_read`.
- A worktree agent is told the folder of its worktree with its task
  ([packages/local/src/workspace-ports.ts](../packages/local/src/workspace-ports.ts)).
- `tools` lists what the agent keeps beyond reading: `write`, `shell`,
  `views`, `recall`, `extensions`. Default: all of them.
- `agent_wait` returns empty at once when none of the agents it waits
  on is running or queued, and when the turn is stopped.

## Tools for agents

- `post({ kind, text, to? })`: `kind` is `status` or `question`; `to`
  is `coordinator` (default), another agent's name, or `all`.
- `agent_read({ id })`, as above.
- An agent's final reply of each turn is posted to the coordinator as
  a `result`; a failed turn posts `Failed:` and the reason, then for
  an agent with a worktree or sandbox of its own what became of its
  work once that is closed: the branch and its diffstat, that it made
  no changes, or that the changes did not come back and the sandbox is
  kept for `/sandbox clean`
  ([packages/team/src/failure-text.ts](../packages/team/src/failure-text.ts)).
  The result waits for the checkout to close, at most 30 seconds
  ([failure-notices.ts](../packages/team/src/failure-notices.ts)); if
  it is still closing it says so, and the outcome follows as a message
  from the system. `agent_wait` waits for it. A failed agent's
  checkout closes by itself, so there is no stop to send, and
  `agent_send` to it gives the same account. The result's text is the
  written reply, with no command markers. The commands the agent ran
  travel beside it
  ([packages/team/src/agent.svelte.ts](../packages/team/src/agent.svelte.ts)).

Agents do not get `agent_spawn`, `agent_send`, `agent_wait` or
`agent_stop`, so they cannot start agents of their own.

## Landing a branch

When a worktree or sandbox agent finishes with commits, svarness lands
its branch `agents/<name>`
([packages/team/src/branch-desk.svelte.ts](../packages/team/src/branch-desk.svelte.ts)):

1. It pushes the branch to the remote your current branch follows and
   opens a pull request into that branch with `gh`
   ([packages/local/src/branch-review.ts](../packages/local/src/branch-review.ts)).
   You are not asked: the agents panel shows the pull request's URL on
   the agent's row and the coordinator is told. Your checkout is not
   touched.
2. If no pull request can be opened (your branch follows no remote, or
   `gh` is missing, not signed in or the remote is not GitHub),
   nothing is pushed and you are asked once whether to merge it, with
   its diffstat, labelled with the agent. The question is on the same
   channel as `ask_user` and project trust (see
   [ask-user](ask-user.md)), in the terminal and in the browser twin,
   and waits its turn if another question is open. The choices are
   Merge, which merges into the checkout's current branch, and Not
   now, which leaves the branch as it is; ↑ and ↓ choose, Enter
   answers, and Esc leaves the branch.

To have neither, choose F2 → Approvals → Finished branch → Keep the
branch. `git branch --list 'agents/*'` lists kept branches and
`git diff HEAD...agents/<name>` shows the changes since the common
ancestor with your checkout.

- Merge uses git, fast-forwarding or making a merge commit as git
  decides. It refuses, with the reason and the branch unchanged, when
  the checkout has staged changes, uncommitted or untracked changes to
  a file the branch changes, or is mid-merge. A conflict is aborted,
  leaving the checkout as it was. A refused merge keeps the branch,
  shows the reason on the agent's row (`agent.landed`) and tells the
  coordinator.
- Commits svarness makes for you, the merge commit and what an agent
  leaves uncommitted in its worktree, are by your
  `git config user.name` and `user.email`
  ([packages/local/src/git-identity.ts](../packages/local/src/git-identity.ts)).
  Only a part you have not set becomes `svarness` or
  `svarness@localhost`, and the result says so.
- Once the branch has landed the coordinator gets a `result` message
  from `system` saying how: the pull request's URL, what the merge
  reported, why it was refused, or that it was left. An agent in a
  sandbox runs its changes and commands at once like any other; its
  work comes back as a branch.

## Sandboxes

`agent_spawn` with a provider id opens a sandbox named
`<workspace id>-<agent>`
([packages/sandbox/src/agent-workspace.ts](../packages/sandbox/src/agent-workspace.ts),
opened by
[packages/app/src/extensions/sandbox/setup.ts](../packages/app/src/extensions/sandbox/setup.ts)):

1. It refuses before opening one when branch `agents/<name>` exists or
   a sandbox of that name is left at the provider.
2. The repository goes in as you have it, uncommitted changes included
   ([hand-in.ts](../packages/sandbox/src/hand-in.ts)). The sandbox's
   repository has your git history up to HEAD and the default branch,
   with your uncommitted changes as one commit on top, unless the
   history is withheld ([sandboxes](sandboxes.md#git-history)); the
   agent's notes say which. The local commit it started from is kept
   as `refs/svarness/sandboxes/<sandbox>`.
3. The agent's read tools, writer, shell, check and views run in the
   sandbox. With its task it gets the sandbox root and the branch its
   changes come back on. Its context is built for the sandbox
   ([box-context.ts](../packages/model/src/box-context.ts)): the
   instruction files and skills inside the repository are named by
   their path under the sandbox's root, where step 2 put them; the
   user's own (`~/.agents`, and instruction files in folders above the
   repository) are copied, when Sandbox user files is on, into
   `.svarness-user/` under the root, which the sandbox's git ignores,
   so they are not in the agent's diff
   ([user-context.ts](../packages/sandbox/src/user-context.ts)); the
   role file stays on this machine. A worktree agent gets the paths of
   this checkout, which its read tools can read.
4. When the agent is stopped (`agent_stop`) or the team shuts down,
   its changes come back as one commit on `agents/<name>`
   ([hand-back.ts](../packages/sandbox/src/hand-back.ts)); the sandbox
   is deleted only after the branch exists. With no changes, no branch
   is left. The agent's `result` names the branch, the commit count
   and the diffstat, and the coordinator gets a message from the
   system with the branch and diffstat (or that nothing changed).
5. If the changes cannot come back, or svarness exits first, the
   sandbox is kept; the agent records why (`workspace_error`), and
   `/sandbox clean` tries again ([sandboxes](sandboxes.md#clean-up)).
   The coordinator is told the same, by a message from the system.

## Delivery

Messages have an id (`m1`, `m2`, …), sender, recipient, kind, text and
time
([packages/team/src/mailbox.svelte.ts](../packages/team/src/mailbox.svelte.ts)).

- `status` wakes nobody. It sets the agent's latest status, which
  `agent_wait` lists beside each agent.
- `result` and `question` wake the recipient, once each
  ([packages/team/src/coordinator-inbox.ts](../packages/team/src/coordinator-inbox.ts)):
  - to an `agent_wait` call waiting on the sender, as its result;
  - otherwise into the recipient's queue: while it replies, as
    steering that joins the turn after the current tool calls (see
    [queue](queue.md)); when idle, as a message that starts a turn.
  - `agent_wait` takes back a message still waiting in the
    coordinator's queue.
- What is delivered names the sender, says it is not from the user and
  carries no more authority than the user's request, and is cut at
  1,500 characters with the id for `agent_read`.
- A result that ran commands shows in the coordinator's transcript as
  its report and one collapsed row, such as
  `54 commands run, 2 failed`. Opening the row lists each command with
  its recorded outcome, such as `pnpm run test - exit 0`; it is
  read-only and runs nothing. The coordinator's model is told the
  count, such as `54 commands run, 2 failed`, not the list.

- In the conversation, a delivered message shows as one row, in the
  terminal and the browser twin alike, such as
  `▸ Result from agent fix-review-223 · 14 commands run · 3 changes (click to expand)`,
  `▸ From the system: agents/observability-250 was merged`. A click
  opens the agent's text, with the commands behind the row above; in
  the terminal Ctrl+T opens every one. A question from an agent is not
  collapsed: its text shows under its row, since you answer it. The
  row is drawn from the message's header
  ([packages/view/src/team-message.ts](../packages/view/src/team-message.ts));
  the model still reads the whole message.

The mailbox is kept in memory for the session; it is not saved yet.

## The agents panel

Under the composer, in the terminal and the browser twin, one row per
agent: name, status, the workspace tool it is running or else its
latest `status` post, and its branch when it has one. The rows come
from `Team.listed`
([packages/team/src/team.svelte.ts](../packages/team/src/team.svelte.ts))
through `agent_row`
([packages/view/src/agents.ts](../packages/view/src/agents.ts)); the
words are in
[packages/view/src/wording/agents.ts](../packages/view/src/wording/agents.ts).

- Rows of agents that are done, failed or stopped stay until the
  user's next message to the coordinator (`Team.user_sent`); queued,
  running and idle agents stay.
- Resuming a coordinator session adds its saved agents after the live
  ones, with the status `ended` (see [sessions](sessions.md)). They
  stay when the user sends a message. A live agent of the same name
  hides the ended one. `with_ended` builds this port from the team and
  the ended agents
  ([packages/view/src/agents.ts](../packages/view/src/agents.ts)).
- The terminal shows four rows at once and follows the selection
  ([apps/terminal/src/agent/panel.svelte](../apps/terminal/src/agent/panel.svelte));
  the page lists them all, scrolling after nine rem
  ([apps/web/src/client/agents-panel.svelte](../apps/web/src/client/agents-panel.svelte)).

### Keys

| Key                  | Does                                                             |
| -------------------- | ---------------------------------------------------------------- |
| Down, empty composer | Selects the first row                                            |
| Up / Down            | Moves the selection; Up on the first row leaves the panel        |
| Enter                | Opens the selected agent's conversation                          |
| `x`                  | Stops the selected agent                                         |
| Esc                  | Leaves the panel; in an agent's view, returns to the coordinator |
| Any other key        | Leaves the panel and is typed                                    |

A click on a row opens it (terminal and page). `/agents` lists the
team; `/agents <name>` opens one, and Tab completes names
([packages/app/src/agent/slash.ts](../packages/app/src/agent/slash.ts)).
The page's keys are in
[apps/web/src/client/extensions/agents/](../apps/web/src/client/extensions/agents/index.ts).

### An agent's view

The transcript shows that agent's conversation with the same reply
rendering, and a line over it says whose it is. The composer's title
reads `To agent <name>`. In the view:

- Enter sends to the agent with `Team.send`: while it runs the text
  joins its turn at the next tool call, when it is idle it starts a
  turn. A finished agent refuses with the reason. Text only: images
  are not sent.
- The coordinator's queue, pins and undo (Ctrl+Z) are not shown or
  reachable from the view. In the page they are left out of the state
  while an agent is open
  ([apps/web/src/state.svelte.ts](../apps/web/src/state.svelte.ts)).
- Select the agent's row (Down) and press `x` to stop it.
- Esc returns to the coordinator's conversation. The coordinator keeps
  running while an agent's view is open.

An ended agent has no live conversation, so Enter on its row (or
`/agents <name>`, or a click in the page) resumes its saved session as
the conversation, as `/history` does (see [sessions](sessions.md)):
you can prompt it like any session. It refuses while the agent is
still running. A message sent to an ended agent by name is refused
with that reason, and `x` on its row does nothing. Press `h` on a
selected ended row to hide it, including after resume. Its session
stays in [history](sessions.md) and searchable by recall. An idle
agent is still live: `h` does not hide it.

The page keeps its own choice of agent: the terminal's view and the
page's are independent. Its actions are `agent_view`, `agent_hide`,
`resume`, `agent_stop` and `send` with an `agent` name
([apps/web/src/wire/index.ts](../apps/web/src/wire/index.ts)).

## Sessions and usage

- Each agent has a session id of its own. When an agent's turn ends,
  its transcript and telemetry are saved as an agent session linked to
  the coordinator's session (see [sessions](sessions.md)). The
  coordinator's session is saved when its own turn ends, so an agent
  that finishes first waits and is saved just after.
- An agent's requests and tool calls are recorded in the
  [observability log](observability.md) under the agent's session, not
  the coordinator's.
- The coordinator's `/usage` and `#/usage` include its agents (see
  [usage](usage.md)).
