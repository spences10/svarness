# @svarness/sqlite-explorer

Browse local SQLite databases from an interactive svarness terminal.

## Install

```sh
svarness install npm:@svarness/sqlite-explorer
```

Run `/reload`, then use `/sqlite` to discover `.db`, `.sqlite` and `.sqlite3`
files in the workspace directory. Pass a file or directory when you want an
explicit location, including a path outside the workspace:

```text
/sqlite ./data/app.db
/sqlite /tmp/fixtures
```

Select a database and table on the left. The SQL editor is local to the view;
no SQL runs while typing or selecting a table. Press `Ctrl+Enter` to submit the
current SQL. Results show column names, values, `NULL`, and a row count. Select
a result row and press `Ctrl+C` to copy its tab-separated values. `Tab` and
`Shift+Tab` move focus, and `Esc` closes the view without discarding the draft.

The extension uses Node 26's built-in `node:sqlite` and closes its database
connections when the view closes.
