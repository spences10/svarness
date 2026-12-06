---
title: Sessions and history
description:
  Saved conversations, resuming, search and the local database.
---

# Sessions and history

- Each launch starts a fresh chat. `/new` starts another.
- A session is titled from its first message unless you name it:
  `/name <text>` names the session you are in and `/name` alone shows
  the name and where it came from (from the first message, generated,
  or named by you). A name survives every later save and appears in
  `/history`; the first message only suggests a title, so it changes
  when an earlier turn is rewritten. A name can be set before the
  first message.
- `/history` lists the 100 most recently updated sessions in this
  workspace. Type a word from a question or an answer to search older
  ones. Choose one to resume. Opening or searching does not run the
  model or restore a pending review.
- Widgets in replies stop on new session, rewind past them, or quit; a
  resumed session shows them as `● ended`. Pinned widgets are saved
  and restart, pinned, on resume.

Storage: `bun:sqlite` at
`${XDG_STATE_HOME:-~/.local/state}/svarness/state.db`. Override with
`SVARNESS_DB_PATH` (`:memory:` for ephemeral). Settings are global
except the check command; history is per workspace.

- Stored text is not encrypted. A reply that quotes a file stores the
  quote.
- Each turn's changes and check result are saved with the data needed
  to undo them. Raw tool payloads, pending reviews and credentials are
  not recorded.
- Each module owns its tables in `packages/<module>/src/schema.sql`
  and upgrades by ordered migrations
  ([packages/history/src/migrations.ts](../packages/history/src/migrations.ts)).
  A database from a newer svarness is refused.

Source:
[packages/history/src/index.ts](../packages/history/src/index.ts).
