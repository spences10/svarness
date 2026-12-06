---
title: Keys
description: Terminal keyboard shortcuts.
---

# Keys

Handler: `onKeyPress` in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte).

| Key                          | Action                                                          |
| ---------------------------- | --------------------------------------------------------------- |
| Enter / Shift+Enter          | Send / insert a newline (terminal support varies)               |
| `@` / `/`                    | Browse workspace files / slash commands                         |
| Tab in a picker              | Complete the highlighted entry without sending                  |
| Shift+Tab                    | Toggle auto-apply / ask before each edit (this session only)    |
| Up / Down in the composer    | Recall earlier prompts (this session, then the workspace)       |
| Backspace after `[Image #n]` | Remove that image attachment                                    |
| Esc while replying           | Stop the turn; declines a pending edit or command               |
| Ctrl+Z (empty composer)      | `/undo`                                                         |
| Esc Esc (empty composer)     | `/rewind` (within 800 ms)                                       |
| Enter / A / E / Esc          | In review: apply / apply all from now / edit contents / decline |
| Enter / A / Esc              | In command review: run / run and switch to auto / decline       |
| Ctrl+T                       | Open or close every thinking block                              |
| Ctrl+P                       | Pin the newest live widget still in its reply                   |
| Ctrl+X                       | Unpin the newest pinned widget                                  |
| F2                           | Settings                                                        |
| F6                           | Theme selector                                                  |
| PgUp / PgDn                  | Scroll                                                          |
| Ctrl+End                     | Jump to the end of the log and follow new output                |
| Ctrl+Home                    | Jump to the top of the log                                      |
| Ctrl+C                       | Quit                                                            |

In the browser twin, Enter sends and Shift+Enter adds a line (see
web).
