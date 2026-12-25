---
'svarness': minor
---

Use `gather(tool, inputs)` in Code Mode to run independent calls and
keep each result or error in input order. Scripts call tools only
through namespaced paths, such as `tools.workspace.read` and
`tools.shell.run`. Extension tools use `tools.extensions.<name>`
unless they specify a custom `script_path`. Direct model calls keep
the registered names.
