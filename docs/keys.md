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
| Enter while replying         | Queue the message for after the reply (see queue)                                |
| Ctrl+Enter while replying    | Redirect the current task with waiting messages and any text in the composer     |
| `@` / `/`                    | Search workspace files / browse slash commands                                   |
| `!` / `!!` then Enter        | [Run a command](shell.md#from-the-composer) and share the result / keep it local |
| Tab / Enter in `@`           | Browse a folder / insert its path. Both keys insert a file path.                 |
| Ctrl+G in `@`                | Show or hide a preview of the selected file                                      |
| Tab in a picker              | Complete the highlighted entry without sending                                   |
| Tab on an empty composer     | Take the suggested next prompt into the composer; never sends                    |
| Home / End in the composer   | Move to the start / end of the current line                                      |
| Up / Down in the composer    | Recall your prompts (this session, then the workspace)                           |
| Up (empty composer, queue)   | Take your newest queued item back to edit                                        |
| Backspace after `[Image #n]` | Remove that image attachment                                                     |
| Hold Space (Talk on)         | Dictate at the caret; release to stop, Esc cancels (see talk)                    |
| Esc while busy               | Stop the newest running composer command, otherwise stop the turn                |
| In `/observability tui`      | ↑/↓ select, Enter expand/inspect, `/` search, `s` sort, `t` type, `?` all keys   |
| Ctrl+P in the trace          | Pin or unpin the live trace and return to the composer                           |
| Ctrl+Z (empty composer)      | `/undo`                                                                          |
| Esc Esc (empty composer)     | `/rewind` (within 800 ms)                                                        |
| Click / Ctrl+click a link    | Preview a file or open a URL in the default application                          |
| Click a successful Read row  | Preview the file; PgUp/PgDn scroll, Esc closes                                   |
| Drag to select text          | Copy the selection to the clipboard                                              |
| Right-click                  | Paste clipboard text into the focused input without sending                      |
| Left-click outside a panel   | Esc: settings, pickers and the other panels float over the conversation          |
| `/agents`                    | Open the agent picker                                                            |
| Up / Down in the panel       | Move the selection without opening a conversation                                |
| Enter in the panel           | Open the selected agent or return to its parent on the Back row                  |
| h on an ended row            | Hide it from the panel; keep its saved session in history                        |
| x in the panel               | Stop the selected agent                                                          |
| Esc in the panel             | Return from an agent to its picker row, or close the picker                      |
| Ctrl+T                       | Toggle activity, thinking, compaction summaries, team messages and long prompts  |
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
release, not on drag. URLs such as `https:` and `mailto:` open in the
[default application](../packages/app/src/system.ts) on the machine
running svarness.

[File links](../packages/app/src/transcript/link-href.ts) resolve from
the workspace and can point outside it. Absolute paths, `~/`, symlinks
and `file:` URLs open in the terminal. The
[read-only preview](../apps/terminal/src/transcript/file-preview.svelte)
slides in and out on the right and fills a narrow terminal. Scroll
with the wheel, arrows or PgUp/PgDn. Files use syntax colours by
extension. Markdown opens rendered; Tab switches between the rendered
view and highlighted source.

Click a reference such as `src/main.ts:89` in prose or inline code to
open the source with line 89 highlighted. Markdown links such as
`[line 89](src/main.ts#L89)` open the same view.

[Right-click](../apps/terminal/src/clipboard.svelte.ts) reads text
from the desktop running svarness through OpenTUI. In a remote
session, use the terminal’s paste shortcut to paste from the local
machine.

Ctrl+Enter needs the kitty keyboard protocol (kitty, WezTerm, Ghostty,
foot, recent iTerm2); Alt+Enter does the same, for terminals without
it.

The agents panel's keys are in [agents](agents.md).
