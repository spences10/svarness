---
title: Usage and telemetry
description:
  What is recorded about model and tool use, and how to see it.
---

# Usage and telemetry

Telemetry records the following in the local database:

- Per model request: provider, model, tokens (input, output, cache
  read, cache write), cost, start and end time, stop reason. A failed
  request stores a generic error.
- Per tool call: tool name, start and end time, error flag, result
  size in bytes.
- Per [shell command](shell.md): status, exit code, start and end
  time. For SQL readers, `command_runs.command` is an empty string on
  new rows. Existing rows can contain command text and are not
  rewritten on upgrade
  ([turns.ts](../packages/telemetry/src/turns.ts)).
- Per side request (made beside the conversation: the next-prompt
  suggestion, a session's automatic name, a compaction summary): kind,
  provider, model, tokens, cost, start and end time, stop reason. A
  side request belongs to a session, not a turn, so a rewind keeps it.
- Not recorded in new rows: prompts, replies, tool arguments, tool
  output, provider error text. Tool arguments and results are in the
  separate [observability log](observability.md).

Side requests are not part of a reply: its usage line and the context
meter count the reply's own requests only. The tokens and cost in
`/usage` include them, so they are what was spent, and a line below
the totals lists them by kind.

An agent (see [agents](agents.md)) is a session of its own, so its
turns, requests, tool calls, tokens and cost are stored under its
session. The session's `/usage` and `#/usage` add its agents to the
totals and list one line per agent, ending with the time its sandbox
was open when it ran in one ([sandboxes](sandboxes.md#cost)); the
workspace's totals already count each agent once, and list none. The
usage line after a reply does not say how much of it was agents: they
run beside the coordinator's turns, so there is no cheap way to
attribute their requests to one reply.

See it:

- `/usage`: totals, side requests by kind, a line per agent and the
  five most-called tools for this session and workspace. Session
  rankings count calls from the coordinator and its agents together.
- A one-line summary after each finished reply, ending in how long it
  took (first request or tool start to last end, the span /usage
  sums).
- While a turn runs, its elapsed time since you sent it: in the
  composer title (status line in the browser twin). It spans retries,
  tool rounds and steering; the next queued message starts its own.
  The browser twin shows "Took 2.3s" under each finished reply.
- `::usage(scope=session|workspace)` in a reply and
  `/watch usage scope=workspace` as a live widget show the same totals
  as `/usage`, including failed tool calls. The widget displays the
  [source’s last reading](../packages/app/src/usage-source.svelte.ts).
- `#/usage` in the browser twin.

## Context meter

The footer's right edge (the status bar in the browser twin) shows how
full the model's context was at the last request, for example
`42k / 200k · 21%`:

- Used is the last request's input, cache read and cache write tokens
  from the records above; the window is the model's `contextWindow`
  from pi-ai, kept with the request.
- It turns the warning colour from 80% of the window. The threshold is
  fixed, not a setting.
- It is hidden before the first request, when the model's window is
  unknown, and after resuming a session (requests of earlier runs are
  not kept in the saved conversation) until the next request.
- On a narrow terminal the key hints are cut short; the meter stays.

## What fills the context

`/context` (and the Context card on `#/usage` in the browser twin)
lists the parts of the last request, largest first. Each
[bar](../packages/app/src/agent/commands.ts) shows the part’s share of
what was sent, not of the model’s whole window:

- the system prompt's sections, each project file (`AGENTS.md`,
  `CLAUDE.md`), the skill list and the tool definitions;
- your messages, replies, this turn's thinking and images;
- tool results: the three largest by name, the rest together.

Each part is an estimate from Pi's `estimateTokens` (characters over
four; a fixed size per image; tool results from their recorded size in
bytes), then scaled so the parts add up to the real input count of the
last request. The line above the list shows the estimate before
scaling, so you can see how far off it was. Only what the request
carried is counted: earlier replies come back as text, not their
thinking or tool results. Telemetry does not record tool arguments, so
a tool result is named by its tool, not by what it read.

The breakdown needs a live model; the offline demo shows the meter
only.

Records are keyed by workspace, session and turn. Records of turns
discarded by rewind are deleted.

Source:
[packages/telemetry/src/index.ts](../packages/telemetry/src/index.ts).
