---
title: Observability log
description:
  What each tool call and model request did, kept in the local
  database so a failed turn can be diagnosed.
---

# Observability log

The numbers behind `/usage` are in [usage](usage.md) and say that a
tool failed. This log says what it was given and what it returned. It
is a table, `events`, in the same `state.db` as sessions and telemetry
([packages/observability/src/schema.sql](../packages/observability/src/schema.sql)).
`/observability` opens the standalone read-only dashboard in your
browser. `/observability tui` opens the live trace in the terminal.

## What is recorded

One row per event:

- `tool_start`: the tool's name and call ID, when it began.
- `tool_end`: the tool's arguments and result text, its error flag,
  start and end time. For `run_command`, the
  [command runner](../packages/core/src/command-run.ts) supplies the
  exit code separately from the output.
- `request`: provider, requested model, responding model when
  reported, stop reason, tokens, context capacity when available, cost
  and error. For visible response text the log can also hold a
  [range and fingerprint](../packages/observability/src/response.ts)
  in the masked transcript, not the text itself.
- `revert`: a turn's changes were taken back
  ([undo, rewind and branch](undo-rewind-branch.md)). Its payload has
  `kind` (`undo`: the file changes of one turn were reverted, written
  when at least one was; `rewind`: the turn was dropped, one row for
  each dropped turn), `files` (whether a rewind also reverted the
  files) and the counts `reverted`, `stale` and `failed`, which are
  the whole operation's. A branch changes nothing and writes no row.
  Telemetry forgets a rewound turn; this log keeps it.

[outcomes.ts](../packages/observability/src/outcomes.ts) records the
revert against the newest run of the turn's prompt (`turn_ordinal`). A
prompt with no run in the log gets no `revert` row.

Older runs may also have a `check` row with the command, status
(`passed`, `failed` or `aborted`), exit code, start and end time, and
output. See [session trace](#session-trace-in-the-browser).

Not recorded: the text and thinking of the reply (sessions keep them),
side requests (suggestions, names, summaries), and the messages sent
in a request.

Columns pulled out of the payload when it is written: `call_id`,
`tool_name`, `is_error`, `error_text`, `exit_code`, `duration_ms`,
`provider`, `model`, the token counts and `cost_usd`. Each row also
has `workspace`, `session_id`, `turn_ordinal`, `sequence` (order
within a run of a turn) and `turn_id`.

`turn_id` names one run of a turn. After a rewind or branch the same
`turn_ordinal` can be run again; the earlier run's events stay, since
it happened. The log is not rewritten the way telemetry is.

Like `/usage`, tool totals, error rates and summed tool time count
completed direct calls. A `codemode` call counts once. Its nested
calls and failures have a separate breakdown, even when the script
handles a failure and succeeds. Both appear in failure lists and
traces.

The [log](../packages/observability/src/index.ts) saves `tool_scope`
(`direct` or `nested`) on completion so pruning the start does not
change the totals. The
[migration](../packages/observability/src/migrations/006-tool-accounting.sql)
uses the matching start's parent ID for older calls. Without a
retained start, an older call counts as direct.

Views:

- `tool_spans`: finished tool calls with scope, start, end and
  duration. A `tool_start` with no `tool_end` for its `call_id` never
  finished.
- `turn_spans`: one row per run of a turn, with counts of requests,
  tools and errors, tokens and cost, `check_outcome` (`failed` when
  the turn's check failed, `passed` when it passed, `none` when it did
  not run or was aborted) and `reverted` (1 when the run's changes
  were undone or the run was rewound, else 0). `started_at` and
  `ended_at` come from the run's requests and tool calls only, so a
  later check or undo does not move it to another day; `events` counts
  every row of the run. A run with only check or revert rows left (its
  events pruned) has no row.

```sh
sqlite3 ~/.local/state/svarness/state.db \
  "SELECT tool_name, error_text, payload_json FROM tool_spans WHERE is_error = 1 ORDER BY ended_at DESC LIMIT 5"
```

## Message delivery

The
[message_outcomes view](../packages/observability/src/migrations/005-message-deliveries.sql)
records the latest outcome for each recipient of team, peer and room
messages. It stores identifiers, timestamps, message kind and reply
links, not body text. The separate tool log and session history may
contain message text.

```sql
SELECT channel, outcome, count(*) AS recipients, sum(unanswered) AS unanswered
FROM message_outcomes
WHERE workspace = :workspace AND session_id = :session
GROUP BY channel, outcome;
```

- `quiet` is progress without a notification. `queued` means accepted;
  `steer` means automatic consumption, including an idle wake, and
  `inbox` means an explicit read. `failed` and `unconfirmed`
  distinguish rejection from an unknown result.
- Offline room posts stay in
  [room history](agents.md#return-to-a-room) until dispatch. They do
  not count as exchanges while pending.
- For peers, the sender records the receipt and the recipient records
  consumption. Match the message ID across reporting sessions. Receipt
  does not imply an answer.
- A nonfailed question counts as unanswered for a recipient until a
  linked reply from that recipient is queued or consumed. The
  [delivery report](../packages/observability/src/deliveries.ts) also
  counts exchanges by pair and distinct model turns in the session and
  its team. Turn counts do not attribute individual model requests to
  messages.

Delivery metadata follows the [retention settings](#retention)
separately from events. Deleting the metadata does not delete room or
team messages.

## Views

`/observability` opens a
[read-only dashboard](../apps/web/src/dashboard/server.ts) in the
default browser. It opens the current session during a reply, or the
overview when idle. Current session opens the live trace. The terminal
prints the private link if a browser cannot open.

The dashboard listens on `127.0.0.1` and has no chat, settings or tool
actions. Keep its private link to yourself. The
[client](../apps/web/src/dashboard/main.ts) removes the token from the
URL fragment and exchanges it for an HttpOnly cookie. The server stops
on exit or reload. A change to the local database refreshes the open
report or trace. `p` pauses or resumes updates.

Click _Search or run_ or press Ctrl+K (Cmd+K on macOS) to open the
[command palette](../apps/web/src/dashboard/command-palette.svelte).
Type to find a report, session tab or dashboard action. Use the arrow
keys and Enter to choose, or Esc to close. Session tabs stay on the
session you’re viewing.

Dashboard reports:

- `#/observability/overview`: cost, turns, tool calls, tool error
  rate, tokens, [cache hits](usage.md) and model request latency (p50,
  p95); cost and turns per day; tools by total time; recent sessions.
  Session counts distinguish the same ID in different workspaces
  ([queries.ts](../packages/observability/src/queries.ts)).
- `#/observability/sessions`: each session with turns, tool errors,
  tokens and cost. `q` searches session IDs, workspace paths, assigned
  names and model IDs. `workspace` filters to one workspace.
- `#/observability/tools`: calls, errors, p50, p95, max and total time
  per tool for direct and nested calls, and the 50 most recent
  failures with their error text, session, turn and call ID. The IDs
  are what a link to the span will use.

### Live trace in the terminal

`/observability tui` opens the current session’s trace in the terminal
without starting a browser. `/observability trace` is an alias.

Each prompt has one or more runs. The latest run, unfinished calls and
runs with failures open automatically. Bars show when requests, tools
and checks ran relative to the other calls in the prompt. Sorting or
filtering leaves the time axis in place.

- ↑/↓ or the mouse wheel moves the selection. Enter or a click toggles
  a run or opens a call’s details. ← goes to the run heading, then
  collapses it. → opens a run. `a` folds or expands all runs.
- `s` cycles through start time, longest duration and highest cost
  within each run. `t` cycles through all, requests, tools and checks.
- `/` searches names, kinds, providers and errors. Enter keeps the
  filter; Esc clears it. `f` shows only failures; `n` selects the
  next.
- `p` pauses or resumes updates. End follows the newest matching call.
  `?` shows the keys. Esc backs out without stopping the reply.
- Ctrl+P pins the latest activity and returns focus to the composer.
  The [pin](../apps/terminal/src/trace/pinned.svelte) sits beside the
  transcript at 110 columns or more, above the composer otherwise. F2
  → Widget width sets the preferred column width for the trace and
  [pinned widgets](widgets.md). Click it or use `/observability trace`
  to inspect. Ctrl+X removes it.

[The panel](../apps/terminal/src/trace/panel.svelte) reads the log
through [session/trace.ts](../packages/app/src/session/trace.ts).
Svelte subscribes to the current session’s trace events while the list
is live. Text deltas do not trigger a read.

### Summary report

`/observability 24h|7d|30d|all` prints a terminal report without
starting the dashboard. Tab completes the argument. The report
includes:

- the overview: turns, requests, tool calls, failures and error rate,
  cost, tokens, and model request latency (p50, p95);
- a Live trace link for the current session, Overview and Tools links
  for the same range, and traces for up to three sessions with recent
  failures when the dashboard is running;
- calls, errors, p50, p95 and max for up to five direct and five
  nested tools, failing tools first. A `+K more` line points to the
  full Tools page;
- the five most recent failures, with the tool, age and an error
  excerpt. Each failure wraps across up to three lines, even for paths
  without spaces. The terminal opens the report at its heading; scroll
  down or press Ctrl+End to reach the failures.

Code:
[observability-command.ts](../packages/app/src/commands/observability-command.ts).
It says the log is unavailable when it is not recorded.

`range` (`24h`, `7d` default, `30d`, `all`) applies to every view; the
view, range and filters are in the URL, for example
`#/observability/sessions?range=30d&q=abc`. Days are cut at the
terminal's local time. Percentiles are nearest-rank over the finished
tool calls (or requests) in the range.

The page reads `GET /api/observability/overview|sessions|tools` with
the same token as every other route
([observability.ts](../apps/web/src/routes/observability.ts)); it
answers 503 when the log cannot be read. The queries are in
[queries.ts](../packages/observability/src/queries.ts), returned by
`open_observability` beside `record`, and typed in
[observability-report.ts](../packages/domain/src/observability-report.ts).
The terminal and dashboard share the
[range and empty overview rules](../packages/rules/src/observability-range.ts).
A range with only checks or reverts has an empty overview. Overview,
sessions and daily counts place a turn at `turn_spans.ended_at`. Each
request and completed tool call counts at its own end time. Events
still held in memory (see Writes) are not counted until written.

## Redaction and size

Every stored string is masked before it is written, with the rules in
[packages/local/src/redact](../packages/local/src/redact/index.ts),
plus the keys stored for models and talk. The masking is a safety net,
not a guarantee: arguments and results can hold other private text.

A payload is at most 32,000 characters (`max_payload_chars` in
[payload.ts](../packages/observability/src/payload.ts)). Arguments are
kept first; a longer result is cut with a `[truncated N characters]`
marker and the row's `truncated` is 1. `error_text` is at most 2,000
characters.

## Writes

Events are held in memory and written in one transaction when a tool
call ends, when a turn ends, or after 100 held events. If a write
fails the held events are dropped and the reply goes on.

## Retention

At startup, events older than the **Keep events for** setting (14 days
by default) are deleted, then all but the newest **Most events kept**
(100,000 by default); see [settings](settings.md#data-and-retention).
No limit for days skips the age step. The defaults are
`retention_days` and `retention_events` in
[index.ts](../packages/observability/src/index.ts); the terminal
passes the settings to `open_observability` through
[open-stores.ts](../packages/app/src/open-stores.ts).
[Terminal startup](../apps/terminal/src/open-app.ts) calls
`prune_events`. [Eval runs](../packages/eval/src/eval/command.ts)
write events without pruning the log.

## Eval runs

Eval attempts (`packages/eval`) write the same events. The `eval_runs`
table labels their sessions with the eval run ID, suite, case, attempt
and model or strategy; see [evals](evals.md#trace-a-run). Each role
gets its own prompt in the same trace. An old label stays until the
last event for that attempt expires, so eval traffic does not enter
workspace recommendations.

## Session trace in the browser

In the dashboard, Current session (`#/session`) shows the live trace.
`#/session/<session id>` shows another session from any workspace.
Adding `?span=<span id>` selects a span. The sessions table links each
session to its trace, and the tools page links each failure to its
span.

[Session totals](../packages/presentation/src/trace/activity.ts) and
the chart include the retained runs, even when the timeline is
filtered. Totals sum completed calls. The chart counts parallel work
once and shows elapsed time outside recorded calls as unattributed.
The [timeline](../packages/presentation/src/trace/activity.ts) and
chart include checks. A check does not extend the
[run duration](../packages/observability/src/trace.ts). If only a
check remains in the trace, its row uses the check's own times.

The [session tabs](../apps/web/src/client/trace/records.svelte) keep
their selection in the URL, for example `#/session?tab=tools`. Turns
lists each run, Tools lists calls, and Events lists log rows,
including tool starts, ends and reverts. Context shows token counts
per request, including cache reads and writes. Only the current
session shows the last request's context breakdown when available.
Search and sort apply to the open table. Select a call to inspect it;
Esc closes its details.

In the standalone dashboard,
[Events](../packages/observability/src/raw-events.ts) searches stored
JSON, for example `type:tool_end tool:read` or
`json:arguments.path=README.md`. Open a row's JSON to see its masked
payload. [Context](../packages/app/src/dashboard/context.ts) shows
available model and reasoning settings, the context snapshot and a
masked preview of the first user prompt. The
[log service](../packages/observability/src/index.ts) keeps up to 16
masked initial system prompt previews in memory, 8,000 characters
each. These previews are not written to the database.

On the Trace tab:

- Prompts appear newest first. Each is a block of runs. A run is one
  `turn_id`: a row for the turn, then its model requests and tool
  calls as bars on one time axis, in start order. A turn rewound and
  sent again is a second run of the same prompt. A steering message
  sent during a reply starts the next ordinal, so the reply's events
  before and after it are two prompts.
- A check is a span named `check`, drawn after the turn's other spans;
  selecting it shows the command, exit code and output. A failed check
  is red like a failed tool; an aborted one is not. A run whose
  changes were undone, or that was rewound, is labelled in its row.
- Click a run heading to expand or collapse it. `a` toggles all runs.
  Search, Type and Sort use the same
  [filters and ordering](../packages/presentation/src/trace/explorer.svelte.ts)
  as the terminal.
- A failed span is red with a `✗`. `f` (or the checkbox) shows failed
  spans only; `n` selects the next matching failure, wrapping.
- Selecting a span shows its start, time, exit code, model, stop
  reason, tokens, cost, error text, arguments and output, read from
  `payload_json`. Tool arguments use JSON syntax highlighting. Trace
  details and failure reports display
  [ANSI colours](../packages/presentation/src/ansi-spans.ts). The
  dashboard
  [matches visible responses](../packages/app/src/dashboard/response.ts)
  against the current or saved transcript. Missing, ambiguous and
  rewound responses are omitted. `Esc` clears the selection.
- A tool call with a `tool_start` and no `tool_end` is drawn open: it
  is running, or never finished.
- Live: the [dashboard](../apps/web/src/dashboard/server.ts) checks
  for changes every 0.8 s. The
  [trace page](../apps/web/src/client/trace/page.svelte) refreshes on
  `/events` notifications, at most once every 0.4 s. After the first
  recorded event, the browser advances elapsed time once a second for
  [runs active in this process](../packages/observability/src/index.ts).
  Completed calls keep their recorded durations. `p` pauses and
  resumes both the clock and incoming updates.
- Calls inside a codemode script appear beneath their parent. The log
  records their names, timing and results (success or failure), not
  their arguments or returned content. The dashboard links agent
  sessions under the call that started them when history identifies
  it.

Authenticated routes: `GET /api/trace?session=` and
`GET /api/trace/span?session=&id=` (without `session`, the current
one). The trace has no event payloads; a span fetch returns one.
`GET /api/trace?info` includes session context when available, using
the same trace. A trace reads at most 5,000 events, newest kept.
Sources: [trace.ts](../packages/observability/src/trace.ts),
[trace.ts](../apps/web/src/routes/trace.ts),
[trace-page.svelte](../apps/web/src/client/trace/page.svelte).
