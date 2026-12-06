---
title: Context sidecar
description:
  Oversized tool output stored locally and searched on demand.
---

# Context sidecar

A tool result over 16 KiB is stored in full in the local database
instead of failing. The model gets a receipt (source id, size, chunk
count) and the first 2 KiB, then reads more with:

- `context_search {query}`: full-text search of stored chunks.
- `context_get {id, from?, to?}`: at most 16 KiB per call.

Stored output is unencrypted, stays on this machine, is scoped to the
workspace and session, and is deleted after 7 days (checked at
launch). Turn it off with the Context sidecar setting (F2); with it
off, oversized output is an error.

Source:
[packages/context/src/context.ts](../packages/context/src/context.ts),
[packages/model/src/workspace-tools.ts](../packages/model/src/workspace-tools.ts).
