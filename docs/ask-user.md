---
title: Ask the user (ask_user)
description:
  The model offers a short list to choose from, answered in the
  terminal or the browser twin.
---

# ask_user

The model calls `ask_user` to offer a short list when it needs a
choice only you can make, such as which package to change. It is not
an approval step: Esc dismisses it, the tool result says so, and the
model carries on.

## What the model sends

- `question` and `options`: 1 to 30 options, each a `label` and an
  optional `description`.
- `multi_select`: let you pick more than one. Default false.
- `free_text`: let you type an answer that is not listed. Default
  true.

The tool call waits for your answer. Stopping the turn cancels it. The
Questions from the model setting (F2 Approvals) turns it off: the
model is then not offered `ask_user` from the next turn, so it chooses
for itself.

## Answering

The question opens in both screens; whichever answers first wins and
the other closes. In the terminal, if another panel (settings,
history, a picker) is open, the question waits until it closes.

- Terminal: a picker over the app. Type to filter, ↑/↓ to move, Enter
  to choose, Esc to dismiss. With `multi_select`, Space ticks a choice
  while the filter is empty and Enter answers the ticked choices (or
  the highlighted one if none is ticked). `Other…` opens a line to
  type your own words; Esc there goes back to the list.
- Browser twin: a form above the composer with radio buttons or
  checkboxes and an optional text field. Space ticks a checkbox, Enter
  answers, Esc dismisses.

Both screens trim typed answers. If the text exceeds the
[answer limit](../packages/ask-user/src/questions.ts), the question
stays open with the length and limit shown. Shorten the text and press
Enter.

The reply shows the question and the answer as a quote. The model gets
the chosen labels and any typed text.

The project trust question (see trust) and the question whether to
merge an agent's branch (see [agents](agents.md#landing-a-branch)) use
the same panel and form, so only one question waits at a time. While
one waits, a question from the model fails and the model is told why;
the merge question and an extension's `ui.confirm` wait their turn
instead.

## Code

- The tool, the pending question and the socket protocol:
  [packages/ask-user/src](../packages/ask-user/src/index.ts).
- Terminal panel:
  [apps/terminal/src/extensions/ask-user](../apps/terminal/src/extensions/ask-user/index.ts).
- Browser form:
  [apps/web/src/client/extensions/ask-user](../apps/web/src/client/extensions/ask-user/index.ts).
- Built as an extension with a `tools` part (docs/extensions.md in the
  repository).
