---
title: Context sidecar
description:
  Oversized tool output stored locally and searched on demand.
---

# Context sidecar

The sidecar stores large tool results locally. The model gets a source
ID, byte and chunk counts, and the first 2,048 UTF-16 code units. The
[thresholds](../packages/domain/src/limits.ts) apply to text, not
bytes:

- Codemode: over 16,384 UTF-16 code units.
- Shell: output cut to its [end](shell.md) that has no saved file,
  such as from a sandbox. The model gets that end and the source ID.
- Extension tools, including MCP: over 32,000 UTF-16 code units after
  [result hooks](extension-api.md#handle-tools-and-results) run. When
  a codemode script calls an extension, the script gets the full
  result. The sidecar applies to the script's output.

- `context_search {query}`: search stored chunks by keyword.
- `context_get {id, from?, to?}`: read chunks by source ID and
  optional inclusive range. If more chunks remain, the result tells
  you where to continue.

[File reads](commands.md#tools) return pages directly, with or without
the sidecar. With Context sidecar off in F2, long results show the
beginning and end with an omission marker between them. See
[output handling](../packages/model/src/tools/result.ts) and
[context tools](../packages/model/src/tools/context.ts).

[Stored output](../packages/context/src/context.ts) is unencrypted and
scoped to the workspace and session. At
[launch](../apps/terminal/src/open-app.ts), svarness removes sources
older than seven days for this workspace.
