---
title: Context sidecar
description:
  Oversized tool output stored locally and searched on demand.
---

# Context sidecar

Workspace tool output over 16,384 characters is stored in full in the
local database. The model gets a receipt (source id, size, chunk
count) and a preview of up to 2,048 characters, then reads more with:

- `context_search {query}`: full-text search of stored chunks.
- `context_get {id, from?, to?}`: whole chunks, up to 16,384
  characters per call. Use the returned `from` to continue.

Long headings are shortened in chunk titles only. The chunk text keeps
the full heading.

Stored output is unencrypted, stays on this machine, is scoped to the
workspace and session, and is deleted after 7 days (checked at
launch). Turn it off with the Context sidecar setting (F2); with it
off, oversized output is an error.

Source:
[packages/context/src/context.ts](../packages/context/src/context.ts),
[packages/model/src/tools/workspace.ts](../packages/model/src/tools/workspace.ts).
