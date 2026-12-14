---
title: Browser twin (/web)
description:
  Open your terminal session in a local browser, send messages,
  inspect diffs and output, and resume saved work.
---

# Browser twin

## Open the same session with /web

Run `/web` in the terminal. svarness prints a private link and tries
to open it in your browser. If no tab opens, use the full link on the
same machine. Keep the terminal running: it owns the session and the
page calls back into it. The link stops working when you exit.

Keep the link private. Anyone who can use it can send messages, change
settings and switch sessions. To try both screens without a provider,
[watch a file change in the demo](examples.md#watch-a-file-change-on-both-screens).

## Send a message

- Enter sends. Shift+Enter adds a line. There is no Send button.
- Type `@` to [mention files or folders](mentions.md). Ctrl+G previews
  a file. Drop or paste [images](images.md) to attach them.
- Hold Space to [dictate](talk.md) when voice input is configured.
- After a reply with nothing queued, a suggested next prompt can
  appear in dim text in the empty composer. Tab takes the suggestion
  for editing; Enter sends. Use `/suggest off` to hide suggestions.

### While a reply is running

- By default, Enter steers the current reply and Ctrl+Enter queues a
  follow-up. The terminal's Enter during a reply setting can swap the
  two. Check the key hints below the composer.
- Click a [queued message](queue.md) to edit it or × to remove it.
- Esc stops the reply. When idle, press Ctrl+Z with an empty composer
  to [undo recorded file edits](undo-rewind-branch.md).

### Run a slash command

Type `/` to see the [commands available in the browser](commands.md).
Up and Down move, Tab completes and Esc closes the picker. Press Enter
to run a command or complete one that needs arguments. Command
messages appear below the conversation until your next send.

The page never sends a line starting with `/` to the model. Unknown
commands and terminal-only commands such as `/login` are refused. Use
the terminal for those. You can still choose a model with `/model` or
change the theme with `/theme` on either screen.

## Review a reply

The transcript includes Markdown, code, [components](components.md),
[views](views.md) and [compaction cards](compaction.md). Pinned
[widgets](widgets.md) sit beside the conversation or below it on a
narrow screen.

- Open a [thinking block](thinking.md), click an edited file for its
  diff or click a command to see its output. Ctrl+O toggles the newest
  shell or codemode output.
- Click inside expanded output to close it, including foldable check
  output in saved replies. Drag to select text without closing it.
- Click a relative file link or successful Read row to see read-only
  text. The page uses `/file?path=` and the same read tool as the
  model.

### Scroll and copy text

The composer stays at the bottom. Scroll up to pause following new
output. Use Page Up and Page Down anywhere in chat. Ctrl+Home goes to
the top; Ctrl+End or Jump to bottom resumes following.

Your messages appear as typed except for backtick code spans and
fences. Other Markdown, links and directives in them are inactive.
Copying the displayed code omits the backticks and fence lines.

Click the count of hidden lines to expand a long message. The browser
shows the first 40 lines. In the terminal the Inline diff setting
controls the count and Ctrl+T also expands the message.

## Answer questions and follow agents

- Answer a [choice from the model](ask-user.md), the
  [project trust question](trust.md) or a prompt to merge an agent's
  branch (`Merge` or `Not now`) on either screen.
- Type `/agents` or click the team status to open the
  [agent picker](agents.md).
- Open History (`#/history`) to see saved agent sessions under their
  coordinators, including hidden agents. Opening an agent resumes its
  session and returns to chat. Use `/history` or `/resume` for the
  saved-session picker.

## Check usage and trace a session

- _Usage_ (`#/usage`): [totals and a tool-time chart](usage.md).
- _Trace_ (`#/session`): the current session's
  [timeline, turns, tools, events and context](observability.md#session-trace-in-the-browser).
- _Observability_ (`#/observability`): overview, session and tool
  views of the log.

## Change shared settings

Press F2 or follow Approvals in the header to change
[Approvals, Activity and Reduce motion](settings.md) for both screens.
Press F2 or Esc to return to chat. The browser follows the terminal's
theme and Splash setting for an empty conversation.

- The header names the model. The composer's top border shows the
  current activity on the left and the session name on the right.
- The composer grows to a third of the window, then counts hidden
  lines on its border. Unlike the terminal it has no line numbers.
- Both screens use the same
  [key hints](../packages/view/src/wording/keys.ts). The browser omits
  terminal-only shortcuts for thinking (Ctrl+T), quitting (Ctrl+C
  twice) and unpinning (Ctrl+X).

### Accessibility

With Reduce motion on or the browser requesting reduced motion, rows
and scroll jumps are instant. The splash and title spinner stay still.

[Markdown](../packages/ui/src/markdown.svelte) exposes heading levels,
lists and items, tables with rows, headers and cells, block quotes,
rules, inline code and task checkboxes with their state. Expandable
rows report whether they are open. Grid lines, list markers and the
`#` before deep headings are hidden from assistive technology. Screen
reader behaviour is unverified.

## Security and access

### Local link and cookie

- The server listens on `127.0.0.1` on a random port. Each request
  needs a random 32-byte token. The first page load uses the token in
  the link, then the browser uses an `HttpOnly`, `SameSite=Strict`
  cookie. The server also accepts an `x-svarness-token` header.
- Restarting and running `/web` gives a new token. The wrong `Host`
  gets 403 to prevent DNS rebinding. There are no CORS headers.
- `POST` needs the token, `Content-Type: application/json` and a
  same-origin `Origin` if provided.

### What the page can do

The server validates actions against a fixed list. The page can't
write files or run commands outside those actions. `/api/mentions`
lists workspace paths and `/file` serves previews.

- Allowed slash commands run in the terminal process without an extra
  approval. They can change settings (`/suggest`), the session
  (`/new`, `/name`, `/compact`, `/undo`) or widgets.
- Picker choices must match rows the terminal would offer. They can
  change the model or theme and remove a stored login (`/logout`). The
  `resume` action switches sessions without another prompt.
- Model-written views run in an `<iframe sandbox="allow-scripts">`
  with an opaque origin. The content security policy blocks fetches,
  images, fonts, nested frames and forms.

Source: [browser app](../apps/web/src/client/app.svelte),
[composer](../apps/web/src/client/composer.svelte),
[transcript](../apps/web/src/client/transcript.svelte),
[access checks](../apps/web/src/access.ts),
[server](../apps/web/src/server.svelte.ts) and
[view isolation](../apps/web/src/views.ts).
