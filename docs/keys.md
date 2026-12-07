---
title: Keys
description: Terminal keyboard shortcuts.
---

# Keys

Handler: `onKeyPress` in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte).

| Key                          | Action                                                           |
| ---------------------------- | ---------------------------------------------------------------- |
| Enter / Shift+Enter          | Send / insert a newline (terminal support varies)                |
| Enter while replying         | Queue the message for after the turn (see queue)                 |
| Ctrl+Enter while replying    | Steer: add the message to the turn at its next tool step         |
| `@` / `/`                    | Browse workspace files / slash commands                          |
| Tab in a picker              | Complete the highlighted entry without sending                   |
| Tab on an empty composer     | Take the suggested next prompt into the composer; never sends    |
| Shift+Tab                    | Toggle auto-apply / ask before each edit (this session only)     |
| Up / Down in the composer    | Recall earlier prompts (this session, then the workspace)        |
| Up (empty composer, queue)   | Take the newest queued item back to edit                         |
| Backspace after `[Image #n]` | Remove that image attachment                                     |
| Hold Space (Talk on)         | Dictate at the caret; release to stop, Esc cancels (see talk)    |
| Enter at the round limit     | Continue the turn for as many tool rounds again (empty composer) |
| Esc while replying           | Stop the turn; declines a pending edit or command; queue sends   |
| Ctrl+Z (empty composer)      | `/undo`                                                          |
| Esc Esc (empty composer)     | `/rewind` (within 800 ms)                                        |
| Enter / A / E / Esc          | In review: apply / apply all from now / edit contents / decline  |
| Enter / A / Esc              | In command review: run / run and switch to auto / decline        |
| Ctrl+T                       | Open or close every thinking block                               |
| Ctrl+O                       | Open or close the output of the newest command                   |
| Ctrl+P                       | Pin the newest live widget still in its reply                    |
| Ctrl+X                       | Unpin the newest pinned widget                                   |
| F2                           | Settings                                                         |
| F6                           | Theme selector                                                   |
| PgUp / PgDn                  | Scroll                                                           |
| Ctrl+End                     | Jump to the end of the log and follow new output                 |
| Ctrl+Home                    | Jump to the top of the log                                       |
| Ctrl+C                       | Quit                                                             |

Ctrl+Enter needs the kitty keyboard protocol (kitty, WezTerm, Ghostty,
foot, recent iTerm2); Alt+Enter also steers, for terminals without it.

In the browser twin, Enter sends (queues during a reply), Ctrl+Enter
steers and Shift+Enter adds a line; Tab on an empty composer takes the
suggested next prompt. Esc stops a reply, Shift+Tab switches the edit
mode, Ctrl+Z on an empty composer undoes the last turn, and Enter on
an empty composer continues past the round limit (see web and queue).
