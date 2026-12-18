# @svarness/collaboration

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/collaboration?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/collaboration)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/spences10/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/spences10/svarness/main/assets/readme-hero.png)](https://svarness.com)

Bring agents and live svarness sessions into a room. Address a
message to one member or the whole room, follow replies and share a
plan. Rooms require the [Agents extension](https://github.com/spences10/svarness/tree/main/extensions/agents).

## Install

```sh
svarness install npm:@svarness/collaboration
svarness install npm:@svarness/agents
```

In an open session, run `/reload`, then `/extensions` to check the installation.

## Rooms

The [entry](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/index.ts) registers `/room` and a messaging provider.
It uses the public `svarness` types, the host's channel store and an
Agents provider. The package owns
[recipient discovery](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/participants.ts),
[delivery](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/delivery.ts), [threads](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/room-feed.ts) and the
[plan format](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/types.ts).

Use `/room release` to create a room and `/room invite` to choose another
session. [Rooms](https://github.com/spences10/svarness/blob/main/docs/agents.md#rooms) use saved session IDs and
a shared state database.

For a private message, select a Session or Agent in the
[@ picker](https://github.com/spences10/svarness/blob/main/docs/mentions.md#message-a-session-or-agent)
and check the `To` line before sending. Typing `@name` alone leaves the
message in your conversation, even with a room open.

With a room selected, `/room` or `/room history` opens the channel.
Use `/room list` to manage rooms. The [channel](src/room-feed.ts)
updates existing assignment rows without posting new messages. It
shows each owner, the delivery of their assignment or review notice,
and the status they reported. A changed dependency puts the task in
review, even if an earlier report said it was verified. Open plan
questions show who needs to answer.

Expand the overview to see member availability separately from
[task activity](src/activity.ts). Online means reachable. A delivered
notice does not mean work started. Local agent status describes the
agent, not a particular task. Other sessions' private work and agent
mail are not shared. Without a room report, the channel cannot tell
whether an owner started or finished work.

Posts appear newest first. Enter expands the thread; Esc returns to
the list and Home returns to the top. Close the feed to compose:

- `/room post Build passed` shares an update without notifying anyone.
  Mentions inside this text are plain text.
- `/room @api Check the contract` notifies one member. `/room @all`
  with a message notifies everyone.
- `/room reply` selects a post and notifies its author. Replies are
  visible in the room. Use `/room plan decide` to record a decision.

## Coordinate tasks from chat

You can start without a room. For example:

> Create a release room and invite the open backend and frontend
> sessions. Set the goal to check the release contract. Assign the
> API check to backend and the client review to frontend, with the
> API task as a dependency. Collect both owners' findings and evidence.

The [plan tools](src/plan-tools.ts) use the same posts as `/room plan`:

- `room_create` creates a room and returns its ID without leaving it
  selected in your composer.
- `room_invite` lists candidates for a room or invites one by its full ID.
  It can recruit an existing live session or a local agent. It doesn't
  start another terminal session or wake a member just for joining.
- `room_update` sets a goal, opens a question with an owner, or records
  a decision. To revise a goal or decision, use the item's current ID
  and version from `room_plan`. Changes flag affected tasks for review.
- `room_plan` lists rooms, reads one by ID, or follows an item's history.
  Reading doesn't select a room or consume messages.
- `room_assign` creates a task and notifies the assigned member. A dependency
  flags a task for review when the plan changes; it doesn't delay delivery.
  Sessions receive a reference to the task in `room_plan`. Agents in the
  room receive the task text. A superseded assignment arrives as an update.
- `room_report` lets the owner post progress, a blocker, a handoff or a
  verified result. Reports stay quiet unless the owner specifies a member
  to notify. A notified session receives a short reference to the full
  report in `room_plan`. A verified report records the owner's evidence and clears
  review; the tool doesn't run checks. If the task changed, read it again.

Open a report to inspect its thread. The owner can share a
`files` list and `checks` with a `name` and `result` (`passed`, `failed` or
`not_run`) through `room_report`. Only include paths and results you can
attribute to that task. These are owner reports, not a scan of the
checkout. Missing lists show as unavailable. Opening a report does
not run a command or notify its author.

The tools are available to live sessions connected to Collaboration,
even before they join a room. Private workers never inherit them.

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
