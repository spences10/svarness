---
title: Settings (F2) and themes
description: The settings panel, its fields and the theme selector.
---

# Settings

F2 or `/settings` opens the panel: Up / Down to move, Left / Right to
change a choice, Enter to edit text, Esc to close. Changes save
immediately. Fields:
[apps/terminal/src/settings.svelte.ts](../apps/terminal/src/settings.svelte.ts).

| Setting         | Values                | Notes                                               |
| --------------- | --------------------- | --------------------------------------------------- |
| Theme           | built-in palettes     | Also F6 / `/theme`                                  |
| Edit mode       | Auto-apply, Ask first | Default for new launches; Shift+Tab is session-only |
| Check command   | argv, e.g. `bun test` | Per workspace; same as `/check`                     |
| Inline diff     | 6, 12, 24 lines, Full | Diff lines per edit in the transcript               |
| Context sidecar | On, Off               | Store oversized tool output for search. Default On  |
| Model           | provider model id     | Blank uses the default; `OPENAI_MODEL` wins         |

Live mode uses the Pi Codex login unless `OPENAI_API_KEY` is set.
Themes are defined in [packages/view](../packages/view/src/index.ts);
`/theme` or F6 picks one, Esc cancels. The choice is saved.
