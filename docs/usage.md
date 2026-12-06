---
title: Usage and telemetry
description:
  What is recorded about model and tool use, and how to see it.
---

# Usage and telemetry

Recorded as numbers only, in the local database:

- Per model request: provider, model, tokens (input, output, cache
  read, cache write), cost, start and end time, stop reason. A failed
  request stores a generic error.
- Per tool call: tool name, start and end time, error flag, result
  size in bytes.
- Not recorded: prompts, replies, tool arguments, tool output,
  provider error text.

See it:

- `/usage`: totals and most-used tools for this session and workspace.
- A one-line summary after each finished reply.
- `::usage(scope=session|workspace)` in a reply, or
  `/watch usage scope=workspace` as a live widget.
- `#/usage` in the browser twin.

Records are keyed by workspace, session and turn. Records of turns
discarded by rewind are deleted.

Source:
[packages/telemetry/src/index.ts](../packages/telemetry/src/index.ts).
