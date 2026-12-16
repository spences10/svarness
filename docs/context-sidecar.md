---
title: Context sidecar
description:
  Oversized tool output stored locally and searched on demand.
---

# Context sidecar

When a
[workspace tool result](../packages/model/src/tools/workspace.ts)
exceeds 16,384 UTF-16 code units, the sidecar stores the text locally.
The model gets a source ID, byte and chunk counts, and the first 2,048
code units. The byte count is not the threshold.

- `context_search {query}`: search stored chunks by keyword.
- `context_get {id, from?, to?}`: read chunks by source ID and
  optional inclusive range. If more chunks remain, the result tells
  you where to continue.

With Context sidecar off in F2, an oversized file read returns an
error. [Shell commands](../packages/model/src/tools/command.ts) return
the end of the output instead.

[Stored output](../packages/context/src/context.ts) is unencrypted and
scoped to the workspace and session. At
[launch](../apps/terminal/src/open-app.ts), svarness removes sources
older than seven days for this workspace.
