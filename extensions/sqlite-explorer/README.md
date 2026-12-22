# @svarness/sqlite-explorer

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/sqlite-explorer?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/sqlite-explorer)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/svarness/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/svarness/svarness/main/assets/readme-hero.png)](https://svarness.com)

Explore SQLite tables, inspect fields and run SQL in the terminal.

## Install

```sh
svarness install npm:@svarness/sqlite-explorer
```

In an open session, run `/reload`, then `/extensions` to check the
installation.

## Use SQLite Explorer

Use `/sqlite` to discover `.db`, `.sqlite` and `.sqlite3` files in the
workspace directory. Pass a file or directory when you want an
explicit location, including a path outside the workspace:

```text
/sqlite ./data/app.db
/sqlite /tmp/fixtures
```

You can also ask the agent to open SQLite Explorer. The `open_sqlite`
tool opens the same view without executing SQL or returning rows to
the model.

Select a database and click a table to inspect its fields, types, keys
and defaults. The editor suggests a `SELECT` query unless you have a
custom draft. SQL is highlighted as you type. `Enter` inserts a
newline and `Ctrl+Enter` runs the query, including writes, on the
selected database. Use Fields and Results to switch back to the last
query result.

Results show column names, values, `NULL`, and a row count. Select a
result row and press `Ctrl+C` to copy its tab-separated column names
and values. `Tab` and `Shift+Tab` move focus, and `Esc` closes the
view and restores your chat draft.

The extension uses Node 26's built-in `node:sqlite` and closes its
database connections when the view closes.

[SQLite Explorer guide](https://svarness.com/docs/sqlite-explorer) ·
[Build and test with the packed CLI](https://github.com/svarness/svarness/blob/main/extensions/README.md)
