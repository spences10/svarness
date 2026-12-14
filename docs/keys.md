---
title: Keys
description: Terminal keyboard shortcuts.
---

# Keys

Handler: `onKeyPress` in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte).

| Key                          | Action                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------- |
| Enter / Shift+Enter          | Send / insert a newline (terminal support varies)                                |
| Enter while replying         | Steer: add the message to the turn at its next tool step (see queue)             |
| Ctrl+Enter while replying    | Queue the message for after the turn; a setting swaps the two                    |
| `@` / `/`                    | Search workspace files / browse slash commands                                   |
| Tab / Enter in `@`           | Browse a folder / insert its path. Both keys insert a file path.                 |
| Ctrl+G in `@`                | Show or hide a preview of the selected file                                      |
| Tab in a picker              | Complete the highlighted entry without sending                                   |
| Tab on an empty composer     | Take the suggested next prompt into the composer; never sends                    |
| Up / Down in the composer    | Recall earlier prompts (this session, then the workspace)                        |
| Up (empty composer, queue)   | Take the newest queued item back to edit                                         |
| Backspace after `[Image #n]` | Remove that image attachment                                                     |
| Hold Space (Talk on)         | Dictate at the caret; release to stop, Esc cancels (see talk)                    |
| Esc while replying           | Stop the turn; queue sends                                                       |
| In `/observability tui`      | ↑/↓ select, Enter expand/inspect, `/` search, `s` sort, `t` type, `?` all keys   |
| Ctrl+P in the trace          | Pin or unpin the live trace and return to the composer                           |
| Ctrl+Z (empty composer)      | `/undo`                                                                          |
| Esc Esc (empty composer)     | `/rewind` (within 800 ms)                                                        |
| Click / Ctrl+click a link    | Open a web link in the default browser or preview a workspace file               |
| Click a successful Read row  | Preview the file; PgUp/PgDn scroll, Esc closes                                   |
| Drag to select text          | Copy the selection to the clipboard                                              |
| Right-click                  | Paste clipboard text into the focused input without sending                      |
| Left-click outside a panel   | Esc: settings, pickers and the other panels float over the conversation          |
| F2 (browser twin)            | Open Approvals and Activity; F2 or Esc returns to chat                           |
| `/agents`                    | Open the agent picker                                                            |
| Up / Down in the panel       | Move the selection without opening a conversation                                |
| Enter in the panel           | Open the selected agent or return to its parent on the Back row                  |
| h on an ended row            | Hide it from the panel; keep its saved session in history                        |
| x in the panel               | Stop the selected agent                                                          |
| Esc in the panel             | Return from an agent to its picker row, or close the picker                      |
| Ctrl+T                       | Toggle all activity, thinking blocks, compaction summaries and long user prompts |
| Ctrl+O                       | Open or close the newest shell or codemode output                                |
| Ctrl+P                       | Pin the newest live widget still in its reply                                    |
| Ctrl+X                       | Unpin the trace if pinned, otherwise the newest pinned widget                    |
| F2                           | Settings; PgUp / PgDn jump between sections, Enter folds one                     |
| F6                           | Theme selector: ↓/↑ or j/k preview one row, Shift+↓/↑ jumps five                 |
| PgUp / PgDn                  | Scroll                                                                           |
| Ctrl+End                     | Jump to the end of the log and follow new output                                 |
| Ctrl+Home                    | Jump to the top of the log                                                       |
| Ctrl+C                       | Clear the draft and say to press again; a second press within two seconds quits  |

[Transcript links](../apps/terminal/src/transcript/links.ts) open on
release, not on drag. Web links use the browser on the machine running
svarness. The
[read-only preview](../apps/terminal/src/transcript/file-preview.svelte)
slides in and out on the right and fills a narrow terminal. Scroll
with the wheel, arrows or PgUp/PgDn. Files use syntax colours by
extension. Markdown opens rendered; Tab switches between the rendered
view and highlighted source.

Right-click reads text from the desktop running svarness via
`pbpaste`, `wl-paste`, `xclip` or `xsel`. For a remote session, use
the terminal’s paste shortcut to paste from the local machine.
Sources:
[clipboard.svelte.ts](../apps/terminal/src/clipboard.svelte.ts),
[system.ts](../packages/app/src/system.ts).

Ctrl+Enter needs the kitty keyboard protocol (kitty, WezTerm, Ghostty,
foot, recent iTerm2); Alt+Enter does the same, for terminals without
it.

The agents panel's keys are in [agents](agents.md). The same keys work
in the browser twin's composer.

In the browser twin, Enter sends (steers during a reply), Ctrl+Enter
queues and Shift+Enter adds a line; Tab on an empty composer takes the
suggested next prompt. Esc stops a reply and Ctrl+Z on an empty
composer undoes the last turn.
