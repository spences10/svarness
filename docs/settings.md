---
title: Settings (F2) and themes
description: The settings panel, its fields and the theme selector.
---

# Settings

F2 or `/settings` opens the panel: Up / Down to move, Left / Right to
change a choice, Enter to edit text, Esc to close. Changes save
immediately. Fields:
[apps/terminal/src/settings.svelte.ts](../apps/terminal/src/settings.svelte.ts).

| Setting                | Values                                              | Notes                                                                                                |
| ---------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Theme                  | built-in palettes                                   | Also F6 / `/theme`                                                                                   |
| Edit mode              | Auto-apply, Ask first                               | Default for new launches; Shift+Tab is session-only                                                  |
| Check command          | argv, e.g. `bun test`                               | Per workspace; same as `/check`                                                                      |
| Inline diff            | 6, 12, 24 lines, Full                               | Diff lines per edit in the transcript                                                                |
| Tool rounds per turn   | 25, 50, 100, 250, 500 rounds, Off                   | Tool rounds before a turn pauses to ask; see queue. Off never pauses. Default 100                    |
| Context sidecar        | On, Off                                             | Store oversized tool output for search. Default On                                                   |
| Project context        | On, Off                                             | Send this workspace's AGENTS.md and skills to the model; see skills. Default On                      |
| Next-prompt suggestion | On, Off                                             | One extra request per turn for a prompt Tab takes; default Off                                       |
| Name sessions          | On, Off                                             | One extra request per session to name it from its first exchange; a `/name` name is kept; default On |
| Provider               | any pi-ai provider                                  | Blank uses the first with credentials (see providers)                                                |
| Model                  | that provider's model                               | Tool-capable models only; `SVARNESS_MODEL` wins                                                      |
| Thinking               | Off, Minimal, Low, Medium, High, Extra high, Max    | Only levels the model accepts (see thinking)                                                         |
| Secrets denylist       | entries, comma separated                            | Added to the default denylist; `!name` removes one (see guardrails)                                  |
| Mask secrets           | On, Off                                             | Masks likely secrets in tool output for the model; default On (see guardrails)                       |
| Outside writes         | Always review, Follow edit mode                     | Default Always review (see guardrails)                                                               |
| Shell review           | Follow edit mode, Always review, Review destructive | Default Follow edit mode (see shell)                                                                 |
| Shell allowlist        | first words, comma separated                        | Unreviewed with Always review; `!entry` removes a default (shell)                                    |
| Hidden env vars        | name globs, comma separated                         | Removed before a command runs; `!entry` removes a default (shell)                                    |

Sign-in and credentials: see providers. Themes are defined in
[packages/view](../packages/view/src/index.ts); `/theme` or F6 picks
one, Esc cancels. The choice is saved. The next-prompt suggestion is
also `/suggest on` and `/suggest off`.
