---
title: SQLite Explorer (/sqlite)
description:
  Browse SQLite tables and fields, edit highlighted SQL, run a query
  and copy a result row in the terminal.
---

# SQLite Explorer

Run `/sqlite` to list `.db`, `.sqlite` and `.sqlite3` files in the
workspace directory. You can also pass a file or directory, or ask
“Open `data/shop.db` in SQLite Explorer.” The `open_sqlite` tool opens
the same view without running a query or sending rows to the model.

## Install SQLite Explorer

```sh
svarness install npm:@svarness/sqlite-explorer
```

In an open session, run `/reload`, then check `/extensions`.

## Inspect a table

For example, run `/sqlite data/shop.db`. Select the database, then
click a table. Fields shows column names, declared types, primary
keys, defaults and other constraints. The editor suggests a `SELECT`
query for up to 100 rows. Choosing another table updates the
suggestion but keeps a query you edited yourself.

## Run SQL and copy a row

Enter adds a line in the SQL editor. Ctrl+Enter runs the statement
against the selected database. _Writes change that database._ To try a
query without changing data, list the tables:

```sql
SELECT name FROM sqlite_schema
WHERE type = 'table' ORDER BY name;
```

If the query fails, correct it in the editor and run it again. Switch
between Fields and Results to check the schema without losing the last
result. Select a result row and press Ctrl+C to copy the column names
and values as tab-separated text. Esc closes the database connection
and returns to your chat draft.
