---
title: Context sidecar
description:
  Oversized tool output stored locally and searched on demand.
---

# Context sidecar

When [shell](../packages/model/src/tools/command.ts) or
[codemode output](../packages/model/src/tools/workspace.ts) exceeds
16,384 UTF-16 code units, the sidecar stores the text locally. The
model gets a source ID, byte and chunk counts, and the first 2,048
code units. The byte count is not the threshold.

- `context_search {query}`: search stored chunks by keyword.
- `context_get {id, from?, to?}`: read chunks by source ID and
  optional inclusive range. If more chunks remain, the result tells
  you where to continue.

[File reads](commands.md#tools) return pages directly, with or without
the sidecar. With Context sidecar off in F2, long shell and codemode
results show the beginning and end of the output. See
[output handling](../packages/model/src/tools/result.ts) and
[context tools](../packages/model/src/tools/context.ts).

[Stored output](../packages/context/src/context.ts) is unencrypted and
scoped to the workspace and session. At
[launch](../apps/terminal/src/open-app.ts), svarness removes sources
older than seven days for this workspace.
