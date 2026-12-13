---
title: Check command
description: Run a command after every turn that changed files.
---

# Check command

Set it with `/check pnpm test`, the Check command setting (F2), or at
launch: `svarness --workspace ../proj -- pnpm test`. `/check` with no
arguments clears it.

- Runs after each turn that changed files, in the workspace.
- Runs as an argv list, not a shell expression. Quote arguments with
  spaces.
- Not sandboxed: it inherits the process environment and runs as your
  account. Use a trusted command.
- A failing check does not undo the edits. The result shows in the
  reply and the model is told.
- Stored per workspace.
- The result of each run is kept in the
  [observability log](observability.md#what-is-recorded), with whether
  the turn passed.
- The [`check` widget](widgets.md) re-runs it on workspace changes.

In Compact activity, the result shows the verdict, exit code and
command. A failure also shows the last three output lines. Click a
result with a chevron to read the available output. Expanded activity
shows the output inline. The terminal and browser twin render ANSI
colours in the output without counting the codes toward line width.

Source: [packages/local/src/check.ts](../packages/local/src/check.ts),
[packages/view/src/check-log.ts](../packages/view/src/check-log.ts),
[packages/ui/src/check-output.svelte](../packages/ui/src/check-output.svelte),
[packages/app/src/commands/setting-commands.ts](../packages/app/src/commands/setting-commands.ts).
