---
title: Browser twin (/web)
description: Mirror the session in a local web page.
---

# Browser twin

`/web` starts a local page that mirrors this session and prints its
link (it also tries to open it). The terminal stays the source of
truth; the page calls the same methods. Use the link on the same
machine. It stops working when you exit. F2 or the Approvals link
opens [Approvals and Activity](settings.md). Activity applies to both
screens. Click a reply's summary for its full activity or press Ctrl+O
for the newest command's output.

The page draws Markdown with the same component as the terminal, so
each piece carries an ARIA role: headings (with their level), lists
and list items, tables with rows, column headers and cells, block
quotes, rules, inline code and task boxes (a checkbox with its state).
Grid lines, list numbers and bullets, and the `#` before deep headings
are hidden from assistive technology. Rows that open and close say
whether they are open. Nobody has tested this with a screen reader.

From the page you can: read the transcript (Markdown, code,
directives, diffs, checks, widgets, views, compaction cards), send
messages (Enter sends, Shift+Enter adds a line; there is no Send
button; during a reply Enter steers and Ctrl+Enter queues, see queue),
edit or remove queued messages, type `/` to pick and run the slash
commands that print a message or change a setting (see commands; Up
and Down move, Tab completes, Enter runs, Esc closes, and the message
shows under the conversation until the next send), stop a reply (Esc),
attach images (drop or paste), undo the last turn (Ctrl+Z on an empty
composer), see pinned widgets in a column beside the conversation,
open the thinking block, open a command's output, answer a list the
model offers (see ask-user), the project trust question (see trust) or
whether to merge an agent's branch (Merge, Not now), dictate (hold
Space; see talk), and open the [agent picker](agents.md) with
`/agents` or by clicking the team status. History (`#/history`) lists
saved agent sessions under their coordinators, including hidden
agents. Opening one resumes it as the session, like `/history` in the
terminal, and returns to the chat. `#/usage` shows totals and a
tool-time chart; `#/observability` shows overview, session and tool
views of the observability log; `#/session` shows a session trace (see
observability). As in the terminal, what the app is doing shows on the
left of the composer's top border, the session name on its right, and
the keys on a line under it; the header names the model, as the
terminal's does. Both build the key line from one list, in one order:
the twin leaves out the keys it does not have (`^T thinking`,
`^C ^C quit`, `^X unpin`). The header's links to Usage, History and
Trace (and Approvals, F2) are the twin's way to the pages the terminal
opens with `/usage`, `/history` and F2; the terminal has no links.
Your own message shows as you typed it in both apps, except that
backtick fences and code spans are drawn as code; nothing else in it
is read as Markdown, so it can start no directive or link. Copying it
gives the text as displayed, without the backticks of a code span or
the fence lines. A long message shows its first lines and a line that
counts the rest and opens it: in the terminal as many lines as the
Inline diff setting (Ctrl+T or a click opens it), in the twin 40
lines, as for diffs, with no setting. An empty conversation shows the
same splash as the terminal, following the Splash
[setting](settings.md). The composer grows with the draft, up to a
third of the window, and its top border counts the lines that are out
of view; the terminal also numbers them in a gutter, which the twin
leaves out because a plain textarea cannot line numbers up past a
wrapped line. The composer stays pinned at the bottom and the
transcript follows new output; scroll up to stop following, then use
"Jump to bottom" (or Ctrl+End) to resume. The terminal's scroll keys
work wherever focus is: Page Up/Down scroll the transcript, Ctrl+Home
goes to the top. It follows the terminal theme. When a turn settles
with nothing queued, both composers offer the prompt the model expects
next as dim text over an empty composer; Tab takes it into the
composer and Enter still sends. See commands.

File links in replies open a read-only text view (`/file?path=`). Both
screens [decode the path once](../packages/view/src/markdown-text.ts):
`a%20b.md#top` names `a b.md`, and `%25` names a literal percent sign.
The [twin](../packages/app/src/transcript/link-href.ts) checks that
the path and its symlink target are inside the workspace before using
the model's read tool.

Security:

- Listens on `127.0.0.1`, random port.
- Every request needs a random 32-byte token: in the link for the
  first load, then an `HttpOnly`, `SameSite=Strict` cookie. A new
  `/web` after a restart has a new token.
- Wrong `Host` gets 403 (DNS rebinding). No CORS headers. `POST` needs
  the token, `Content-Type: application/json` and a same-origin
  `Origin` if sent.
- Actions are a fixed, validated list. The page cannot write files or
  run commands except through them; it reads files only through
  `/file`.
- One of those actions runs a slash command from a fixed list (see
  commands) in the terminal's process, with no approval step. That
  includes commands that change settings (`/check` sets the command
  run after edits, `/suggest`), the session (`/new`, `/name`,
  `/compact`, `/undo`) or widgets. Anyone holding the link can run
  them, as they can already send a message or change approvals. Text
  that starts with `/` is always a command and is never sent to the
  model: one the list lacks is refused, as an unknown command or as
  one that runs only in the terminal.
- Another action applies a choice from a list such as `/model` opens,
  and `resume` switches sessions. So the page can change the model and
  the theme, remove a provider's stored login (`/logout`) and switch
  to another saved session. Each choice must be a row the terminal
  would list; there is no approval step.
- The server looks up views and images only in the conversation the
  page shows, including when you open an agent
  ([state.svelte.ts](../apps/web/src/state.svelte.ts)).
- Views run in `<iframe sandbox="allow-scripts">` with an opaque
  origin and a strict CSP: no fetch, images, fonts, frames or forms.

Source:
[apps/web/src/server.svelte.ts](../apps/web/src/server.svelte.ts),
[apps/web/src/views.ts](../apps/web/src/views.ts).
