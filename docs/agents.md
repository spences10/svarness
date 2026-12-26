---
title: Agents and Collaboration
description:
  Run background agents with Agents. Add Collaboration to join shared
  rooms and follow the discussion.
---

# Agents

The model in a live session (the coordinator) can start agents with
`agent_spawn`. Each agent is a second conversation in the same
process, built from the session's tools and settings
([packages/app/src/agent/ports.ts](../packages/app/src/agent/ports.ts)).
Agents run in the background and report through the team's mailbox.
The separately installed Agents extension provides the tools and
`/agents`. Turn it off in [F2 → Extensions](settings.md#extensions).
The offline demo has no agent tools.

To reuse a team across tasks or test whether a reviewer helps, see
[Software factories](software-factories.md).

## Rooms

Agents can message each other directly without a room. To follow a
group discussion,
[install Collaboration and Agents](installing-extensions.md#install-an-npm-extension)
and run `/reload`. In live sessions using the same SQLite database,
each member sees the shared room in `/room`. Opening the room selects
it only in your session. The composer border shows the active room.
Regular prompts still go to your own conversation.

```text
/room release
/room invite api
/room @api Has the public signature changed?
/room @all Keep the existing signature.
```

- `/room` opens the
  [Collaboration workspace](https://github.com/svarness/svarness/tree/main/extensions/collaboration#workspace).
  Select a room for the whole conversation, a member for their shared
  posts, or a direct message recipient for private delivery. In a
  room, Enter notifies the coordinator unless you address someone
  else. The coordinator can involve teammates. Use `/room post` in
  chat for a quiet update. Shift+Enter adds a line. Ctrl+G goes to
  rooms; Esc goes back. Without a full-screen view, the live feed or
  manager opens instead.
- `/room release` opens or creates a room called release. If names
  match, choose by ID. Use `/room list` for the room manager.
- `/room invite` lists live agents and sessions. Add an alias after
  `invite` to choose a shorter mention. The picker shows short IDs;
  delivery uses the complete saved session ID. An invite adds the room
  to the recipient's list without starting a turn.
- By default, unaddressed teammates
  [read along](https://github.com/svarness/svarness/tree/main/extensions/collaboration#let-teammates-read-along)
  and flag impacts on their work. This can start paid turns. Use
  `/room responsibility` to describe each member’s work and
  `/room listen off` to stop listening in that room. Use
  `/room listen on` to resume.
- `/room members` shows the roster. `@coordinator` addresses the
  session that created the room, not necessarily yours. `@all`
  notifies the other members. Use the [@ picker](mentions.md) to send
  directly without a room.
- `/room history` follows shared threads live, newest activity first.
  Enter expands a thread with delivery states. Esc goes back. A post
  ending in `?` shows as open until it has a linked reply. Reading
  does not take mail from the queue. `/room reply` selects a post and
  replies to its author. Private turns and direct messages stay out.
- With updated Agents and Collaboration in both sessions, a live room
  message identifies its author and room. The receiving model can use
  `room_reply` to post in the thread. Answers to a teammate’s directed
  requests return to that teammate automatically. `session_send`
  replies privately, even with a room selected.
- `/room leave` deselects the room but keeps membership.
  `/room remove @name` removes that participant and pending
  deliveries. Deleting a room deletes its shared history for everyone,
  not their sessions.

### Shared plan

Open a room, then use `/room plan` to follow the plan without starting
a turn. Enter shows an item's history, author, source and
dependencies. Esc returns to the list. Use _Update plan_ in
`/room list` or type `/room plan edit` to make a change.

```text
/room plan goal Ship the API
/room plan question Which response format?
/room plan task Write the client guide
/room plan decide
```

Choose an owner for the question and the task. In the task's
_Dependencies_ picker, select the question, then _Done_. Members can
reply with `/room reply`. The question stays open until someone uses
`/room plan decide` to select a reply or write a decision. Repeat that
command to change the decision. Omitting text when creating an item
lets you select an existing room post or write a new one.

Changes are room posts. The owner, previous author and owners of work
affected through dependencies receive updates through room messaging,
excluding the editor. Goal changes affect all tasks. _Review_ marks
affected work; expand it to see why. Use `/room plan revise` to review
or reassign a task. If another member edits the plan while a picker is
open, reopen the plan and retry.

### Return to a room

Resume the same session with `/resume`. Room selection, members and
posts are stored separately from the session transcript. Mail for
offline participants waits for them to return. For a saved subagent,
resume that agent's session from `/agents`. Starting a new agent with
the same name does not reconnect it. No agent restarts merely because
someone opened a room.

In room history, `pending` waits for reconnect, `claimed` means
dispatch started and `queued` means a live recipient accepted the
message. Only confirmed consumption by the local queue is marked
`delivered`. None of these states means the recipient answered. An
interrupted dispatch with an unknown outcome is not replayed. Separate
database files and in-memory sessions do not share room storage.

The
[Collaboration store](https://github.com/svarness/svarness/blob/main/extensions/collaboration/src/store/index.ts)
imports saved rooms using the
[history import](https://github.com/svarness/svarness/blob/main/extensions/collaboration/src/handoff.ts).
Back up the collaboration directory under the configuration folder
with the session database.

## Tools for the coordinator

| Tool          | Arguments                                                     | What it does                                                                             |
| ------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `agent_spawn` | `name`, `task`, `model?`, `thinking?`, `tools?`, `workspace?` | Starts an agent and returns at once. Extra agents queue when all slots are busy.         |
| `agent_send`  | `message`, `to` or `reply_to`                                 | A running agent gets the message after its current tool call; an idle one starts a turn. |
| `agent_wait`  | `names?`, `timeout_seconds?` (default 300, ≤3600)             | Returns messages, questions and results from those agents, or empty at the timeout.      |
| `agent_stop`  | `name`                                                        | Ends the agent's turn, or takes it out of the queue.                                     |
| `agent_read`  | `id`                                                          | The full text of a mailbox message.                                                      |

- `model` is `provider/model`, or a model id of the current provider,
  of a provider you are signed in to (`/login` or an environment key).
  `thinking` is a level from [thinking](thinking.md). Unset, they
  inherit the coordinator's selection when their model is created and
  keep it for later requests
  ([packages/app/src/agent/team-models.ts](../packages/app/src/agent/team-models.ts)).
  `SVARNESS_MODEL` overrides both unless the coordinator started with
  [`--model`](providers.md#use-an-environment-key-instead).
- `workspace` is where the agent works. The schema lists only the
  places this session has:
  - `here` (default): this checkout.
  - `worktree`: a git worktree of its own on branch `agents/<name>`,
    opened with this checkout's shell settings
    ([packages/local/src/workspace/ports.ts](../packages/local/src/workspace/ports.ts)).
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
- A worker started with `here` inside a worktree or sandbox uses that
  workspace, not the original checkout. Agents in isolated workspaces
  keep team tools but not other inherited extension tools.
- A worktree agent is told the folder of its worktree with its task
  ([worktree setup](https://github.com/svarness/svarness/blob/main/extensions/agents/src/checkout.ts)).
- `tools` lists what the agent keeps beyond reading: `write`, `shell`,
  `views`, `recall`, `extensions`. Default: all of them.
- `agent_wait` returns empty when the turn stops or when the selected
  agents and their workers have no pending work or messages.

## Tools for agents

- `post({ kind, text, to?, reply_to? })`: use `status` without `to`
  for quiet progress, `message` for information or an answer, and
  `question` to ask for a reply. Messages and questions go to
  `coordinator` by default. Set `to` to another agent's name or `all`
  (the coordinator and every other live agent).
- `agent_read({ id })`, as above.
- An agent's final reply of each turn is posted to the coordinator as
  a `result`; a failed turn posts `Failed:` and the reason, then for
  an agent with a worktree or sandbox of its own what became of its
  work once that is closed: the branch and its diffstat, that it made
  no changes, or that the changes did not come back and the sandbox is
  kept for `/sandbox clean`. The result waits for the checkout to
  close, at most 30 seconds; if it is still closing it says so, and
  the outcome follows as a message from the system. `agent_wait` waits
  for it. A failed agent's checkout closes by itself, so there is no
  stop to send, and `agent_send` to it gives the same account. The
  result's text is the written reply, with no command markers. The
  commands the agent ran travel beside it
  ([packages/app/src/agent/agent.svelte.ts](../packages/app/src/agent/agent.svelte.ts)).

### Delegate part of a task

> Start an API lead and a client lead. Have each delegate a read-only
> check to a worker named reviewer, then report its own conclusions.

Each lead can start
[child conversations](extension-sessions.md#child-conversations) with
`agent_spawn` and use `agent_send`, `agent_wait` and `agent_stop` for
its own workers. Workers inherit their immediate parent's model,
thinking level and available tools unless narrowed or overridden.
Names are local to the team. No room is needed.

Use `post` to contact the parent or a sibling. Worker questions and
results go to the lead, not the root session. If two mailboxes have
the same message ID, use `agent_read` with `scope: "parent"` or
`scope: "workers"`. An idle lead can receive a worker result and start
another turn. Stopping the lead stops its workers.

In F2, search for _Agents at once_ to set how many agents can run at
once (default 4). All levels share the slots. A lead waiting for mail
releases its slot so a worker can run even with a single slot. New
worktrees and sandboxes opened by a lead use a team prefix to
distinguish same-named workers. Use the branch reported by the spawn
tool.

## Landing a branch

When a worktree or sandbox agent finishes with commits, svarness lands
its branch `agents/<name>`:

1. It pushes the branch to the remote your current branch follows and
   opens a pull request into that branch with `gh`
   ([branch publishing](https://github.com/svarness/svarness/blob/main/extensions/agents/src/land-branch.ts)).
   You are not asked: the agents panel shows the pull request's URL on
   the agent's row and the coordinator is told. Your checkout is not
   touched.
2. If no pull request can be opened (your branch follows no remote, or
   `gh` is missing, not signed in or the remote is not GitHub),
   nothing is pushed and you are asked once whether to merge it, with
   its diffstat, labelled with the agent. The
   [merge prompt](https://github.com/svarness/svarness/blob/main/extensions/agents/src/branch/review.ts)
   waits its turn if another question is open. The choices are Merge,
   which merges into the checkout’s current branch, and Not now, which
   leaves the branch as it is; ↑ and ↓ choose, Enter answers, and Esc
   leaves the branch.

To have neither, search F2 for _Finished branch_ and choose _Keep the
branch_. `git branch --list 'agents/*'` lists kept branches and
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
  ([packages/local/src/git/identity.ts](../packages/local/src/git/identity.ts)).
  Only a part you have not set becomes `svarness` or
  `svarness@localhost`, and the result says so.
- Once the branch has landed the coordinator gets a `result` message
  from `system` saying how: the pull request's URL, what the merge
  reported, why it was refused, or that it was left. An agent in a
  sandbox runs its changes and commands at once like any other; its
  work comes back as a branch.

## Sandboxes

`agent_spawn` with a provider id opens a sandbox named
`<workspace id>-<agent>`:

1. It refuses before opening one when branch `agents/<name>` exists or
   a sandbox of that name is left at the provider.
2. The repository goes in as you have it, uncommitted changes
   included. The sandbox's repository has your git history up to HEAD
   and the default branch, with your uncommitted changes as one commit
   on top, unless the history is withheld
   ([sandboxes](sandboxes.md#git-history)); the agent's notes say
   which. The host keeps the original HEAD and the local snapshot
   separately for [recovery](sandboxes.md#clean-up).
3. The agent's read tools, writer, shell and views run in the sandbox.
   With its task it gets the sandbox root and the branch its changes
   come back on. Its context is built for the sandbox
   ([workspace-context.ts](../packages/model/src/context/workspace-context.ts)):
   the instruction files and skills inside the repository are named by
   their path under the sandbox's root, where step 2 put them; the
   [host](../apps/terminal/src/live-model.ts) supplies a user file
   plan.
   [Sandboxes](https://github.com/svarness/svarness/blob/main/extensions/sandbox/src/registration.ts)
   uses it only when Sandbox user files is on at agent start. The
   sandbox copies these files (`~/.agents` and instructions from
   folders above the repository) into `.svarness-user/` under the
   root, which the sandbox's git ignores, so they are not in the
   agent's diff; the role file stays on this machine. A worktree agent
   gets the paths of this checkout, which its read tools can read.
4. When the agent is stopped (`agent_stop`) or the team shuts down,
   its [commits](sandboxes.md#git-history) come back on
   `agents/<name>` with any remaining edits in a final commit. The
   sandbox is deleted only after the branch exists. With no commits or
   edits, no branch is left. The agent's `result` names the branch,
   the commit count and the diffstat, and the coordinator gets a
   message from the system with the branch and diffstat (or that
   nothing changed).
5. If the changes cannot come back, or svarness exits first, the
   sandbox is kept; the agent records why (`workspace_error`), and
   `/sandbox clean` tries again ([sandboxes](sandboxes.md#clean-up)).
   The coordinator is told the same, by a message from the system.

## Delivery

Messages have an id (`m1`, `m2`, …), sender, recipient, kind, text and
time.

- `status` without `to` sets the agent's latest status, which
  `agent_wait` lists beside each agent. Nobody is notified.
- A `status` with an explicit recipient becomes a `message`, even when
  addressed to `coordinator`. Team.post reports a missing, stopping or
  finished agent instead of confirming a send.
- `message`, `result` and `question` wake the recipient, once each:
  - to an `agent_wait` call waiting on the sender, as its result;
  - otherwise into the recipient's queue: while it replies, as
    steering that joins the turn after the current tool calls (see
    [queue](queue.md)); when idle, as a message that starts a turn.
  - `agent_wait` takes back a message still waiting in the
    coordinator's queue.
- What is delivered names the sender, says it is not from the user and
  carries no more authority than the user's request, and is cut at
  1,500 characters with the id for `agent_read`.
- Agent questions and messages start open. Results start closed. Click
  a heading to open or close one row. Ctrl+T toggles them together.
  Click a result's command count to see commands and outcomes without
  running them again
  ([packages/ui/src/team-message.svelte](../packages/ui/src/team-message.svelte)).
- When the queue joins several messages for the model, each team
  message has its own row. User text stays outside those rows. The
  transcript keeps the queue boundaries separately from the text
  ([steering.ts](../packages/core/src/steering.ts)). If a saved report
  has multiple paragraphs but no boundaries, the transcript shows the
  text instead of folding it
  ([team-message.ts](../packages/presentation/src/team-message.ts)).

Use `reply_to` with a message ID instead of `to` in `post` or
`agent_send`. The reply goes to the original sender, not to an agent
that reused its name. The final report still goes to the coordinator.

The [team mailbox](../packages/history/src/mailbox.ts) is saved with
its coordinator. `agent_read` returns the full text, time, reply link
and recipient outcomes after resume. Restoring mail does not deliver
it again. A queued delivery interrupted before confirmation appears as
`unconfirmed`. See
[delivery reports](observability.md#message-delivery).

## The agents panel

`/agents` opens a full-screen
[picker](https://github.com/svarness/svarness/blob/main/extensions/agents/src/navigation.ts).
You can also click the status counts in the footer. The picker shows
each agent’s name, status, current tool or latest update, and branch.
Agents waiting for user input appear first.

- Rows of agents that are done, failed or stopped stay until the
  user's next message to the coordinator (`Team.user_sent`); queued,
  running and idle agents stay.
- Resuming a coordinator session adds its saved agents after the live
  ones, with the status `ended` (see [sessions](sessions.md)). They
  stay when the user sends a message. A live agent of the same name
  hides the ended one.

From a live or resumed agent, `/agents` highlights
`Back to parent session` above the agent rows. Press Enter or click
the row to return without opening `/history`. Esc dismisses the picker
without switching sessions.

### Keys

| Key       | Does                                                         |
| --------- | ------------------------------------------------------------ |
| Up / Down | Moves the selection inside the picker                        |
| Enter     | Opens the selected agent's conversation                      |
| `x`       | Stops the selected agent                                     |
| Esc       | Returns to the agent's row; from the picker, returns to chat |

Click a row or use `/agents <name>` to open an agent directly. Tab
completes names using the
[registered command](extension-ui.md#add-a-command-and-an-f2-setting).

### An agent's view

The transcript shows the agent's conversation. The agent's name has a
tinted background on the composer's top border. In the view:

- Enter sends to the agent with `Team.send`: while it runs the text
  joins its turn at the next tool call, when it is idle it starts a
  turn. A finished agent refuses with the reason. Text only: images
  are not sent.
- The coordinator's queue, pins and undo (Ctrl+Z) are not shown or
  reachable from the view.
- Esc returns to the agent's row in the picker. Press `x` there to
  stop the agent, or Esc to close the picker. The coordinator keeps
  running while an agent's view is open.

An ended agent has no live conversation. Press Enter on its row or use
`/agents <name>` to resume its saved [session](sessions.md). You can
prompt it like any session. It refuses while the agent is still
running. A message sent to an ended agent by name is refused with that
reason, and `x` on its row does nothing. Press `h` on a selected ended
row to hide it, including after resume. Its session stays in
[history](sessions.md) and searchable by recall. An idle agent is
still live: `h` does not hide it.

## Sessions and usage

- Each agent has a session id of its own. When an agent's turn ends,
  its transcript and telemetry are saved as an agent session linked to
  the coordinator's session (see [sessions](sessions.md)). The
  coordinator's session is saved when its own turn ends, so an agent
  that finishes first waits and is saved just after.
- An agent's requests and tool calls are recorded in the
  [observability log](observability.md) under the agent's session, not
  the coordinator's.
- The coordinator's `/usage` includes its direct agents, not their
  descendants. Workspace [usage](usage.md) includes all sessions.
