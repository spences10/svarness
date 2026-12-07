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
Nothing in the app reads it yet; query it with `sqlite3`.

## What is recorded

One row per event, for the terminal and the browser twin alike:

- `tool_start`: the tool's name and call ID, when it began.
- `tool_end`: the tool's arguments and result text, its error flag,
  start and end time. For `run_command` the exit code is read from the
  `Exit code N.` line the result starts with.
- `request`: provider, model, stop reason, tokens, cost, error.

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

Views:

- `tool_spans`: finished tool calls with start, end and duration. A
  `tool_start` with no `tool_end` for its `call_id` never finished.
- `turn_spans`: one row per run of a turn, with counts of requests,
  tools and errors, tokens and cost.

```sh
sqlite3 ~/.local/state/svarness/state.db \
  "SELECT tool_name, error_text, payload_json FROM tool_spans WHERE is_error = 1 ORDER BY ended_at DESC LIMIT 5"
```

## Redaction and size

Every stored string is masked before it is written, with the same
rules that mask tool output
([packages/local/src/redact](../packages/local/src/redact/index.ts)),
plus the keys stored for models and talk. Unlike tool output, the log
is masked whatever the `mask_secrets` setting says. The masking is a
safety net, not a guarantee: arguments and results can hold other
private text.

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

At startup, events older than 14 days are deleted, then all but the
newest 100,000 (`retention_days` and `retention_events` in
[index.ts](../packages/observability/src/index.ts)). These are
constants, not settings.

## Eval runs

Eval attempts (`packages/eval`) write the same events. The `eval_runs`
table labels their sessions with the eval run ID, suite, case, attempt
and model; see [evals](evals.md#trace-a-run). Its rows are deleted
with the age limit above.
