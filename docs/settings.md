---
title: Settings (F2) and themes
description: The settings panel, its fields and the theme selector.
---

# Settings

F2 or `/settings` opens the panel: Up / Down to move, Left / Right to
change a choice, Enter to edit text, Esc to close. Changes save
immediately. Fields:
[apps/terminal/src/settings.svelte.ts](../apps/terminal/src/settings.svelte.ts).

| Setting                | Values                                              | Default               | Notes                                                                                          |
| ---------------------- | --------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------- |
| Theme                  | built-in palettes                                   | Midnight              | Also F6 / `/theme`                                                                             |
| Edit mode              | Auto-apply, Ask first                               | Auto-apply            | Default for new launches; Shift+Tab is session-only                                            |
| Check command          | argv, e.g. `bun test`                               | none                  | Per workspace; same as `/check`                                                                |
| Inline diff            | 6, 12, 24 lines, Full                               | 12 lines              | Diff lines per edit in the transcript                                                          |
| Tool rounds per turn   | 25, 50, 100, 250, 500 rounds, Off                   | 100 rounds            | Tool rounds before a turn pauses to ask; see queue. Off never pauses                           |
| Compact automatically  | 16k left (Pi default), 32k left, 64k left, Off      | 16k left (Pi default) | Compact once fewer tokens of the window are left; one extra request each time (see compaction) |
| Context sidecar        | On, Off                                             | On                    | Store oversized tool output for search                                                         |
| Project context        | On, Off                                             | On                    | Send this workspace's AGENTS.md and skills to the model; see skills                            |
| Next-prompt suggestion | On, Off                                             | Off                   | One extra request per turn for a prompt Tab takes                                              |
| Name sessions          | On, Off                                             | On                    | One extra request per session to name it from its first exchange; a `/name` name is kept       |
| Provider               | any pi-ai provider                                  | first set up          | Blank uses the first with credentials (see providers)                                          |
| Model                  | that provider's model                               | choose one            | Tool-capable models only; `SVARNESS_MODEL` wins                                                |
| Thinking               | Off, Minimal, Low, Medium, High, Extra high, Max    | Off                   | Only levels the model accepts (see thinking)                                                   |
| Secrets denylist       | entries, comma separated                            | defaults only         | Added to the default denylist; `!name` removes one (see guardrails)                            |
| Mask secrets           | On, Off                                             | On                    | Masks likely secrets in tool output for the model (see guardrails)                             |
| Outside writes         | Always review, Follow edit mode                     | Always review         | See guardrails                                                                                 |
| Shell review           | Follow edit mode, Always review, Review destructive | Follow edit mode      | See shell                                                                                      |
| Shell allowlist        | first words, comma separated                        | defaults only         | Unreviewed with Always review; `!entry` removes a default (shell)                              |
| Hidden env vars        | name globs, comma separated                         | defaults only         | Removed before a command runs; `!entry` removes a default (shell)                              |

Sign-in and credentials: see providers. Themes are defined in
[packages/view](../packages/view/src/index.ts); `/theme` or F6 picks
one, Esc cancels. The choice is saved. The next-prompt suggestion is
also `/suggest on` and `/suggest off`.
