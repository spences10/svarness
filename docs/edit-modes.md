---
title: Edit modes (auto and ask)
description: How the model's file edits are applied or reviewed.
---

# Edit modes

The model changes files with `edit_file` (replace one exact, unique
snippet) or `write_file` (create or rewrite; missing folders are
created). Each write shows inline as a diff.

- Auto (default): writes inside the workspace apply immediately.
- Writes outside the workspace wait in the review panel in either
  mode, labelled "outside the project", unless the guardrails policy
  sets `review_outside` to false (see [guardrails](guardrails.md)).
- Ask: each write waits in a review panel. Enter applies, A applies
  and switches to auto, E edits the contents first (Ctrl+Enter when
  done), Esc declines. The model is told the outcome and carries on.

Agents ([agents](agents.md)) follow the session's mode. In ask mode
their changes and commands wait in the same review panel, one at a
time in the order they arrived with the coordinator's own, under a
label naming the agent ("Agent scout") and how many more wait. Enter,
A, E and Esc act on the one shown. A switches the session to auto,
which every agent follows; reviews already waiting stay until decided.
O opens the conversation of the agent the review waits for (see
[agents](agents.md)); Esc there returns to the review. The browser
twin shows the same panel and label ([web](web.md)). An agent in a
sandbox is not reviewed per change or command, in either mode; its
work comes back as a branch ([sandboxes](sandboxes.md)).

A branch an agent leaves (`agents/<name>`, see [agents](agents.md)) is
offered for review by default when the agent finishes, in the same
panel and in the agent's view: its diff against the commit it started
from. The user pressing Merge is the request, so it merges without a
further confirmation, whatever the edit mode. Merge, Keep or Discard
are chosen with Enter, K and D.

Switch with Shift+Tab, `/mode`, `--ask` at launch, or the Edit mode
setting (default for new launches; Shift+Tab is session-only).

Shell commands (`run_command`) follow the same mode: auto runs them,
ask reviews each (Enter runs, A runs and switches to auto, Esc
declines). See shell.

Extension tools that ask for it follow the mode too: in ask mode a
call waits in the same panel, headed "Call tool" with its name and
arguments, and Enter, A and Esc act as for a command. MCP tools ask
unless the server marks them `readOnlyHint: true` ([mcp](mcp.md)) or
the Tool call review setting says Run without asking. A call that is
declined is not made and the model is told so. An agent in a sandbox
is not reviewed.

Safety:

- Writes are compare-and-swap: if the file changed on disk since the
  model's snapshot, nothing is written and the model is told to
  re-read.
- The writer rejects symlinks, hard links and denylisted names; see
  guardrails.
- Esc while a reply runs stops it and declines any pending edit.
- Inline diff length is the Inline diff setting (6, 12, 24 lines,
  full).

Source:
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts),
[packages/core/src/review-item.ts](../packages/core/src/review-item.ts)
(the queue of reviews),
[packages/team/src/team.svelte.ts](../packages/team/src/team.svelte.ts)
(agents' reviews).
