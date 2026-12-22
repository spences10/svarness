# @svarness/diff-review

Review the file snapshots recorded on an assistant reply without reading the
current working tree.

## Install

```sh
svarness install npm:@svarness/diff-review
```

Open an assistant reply with recorded file changes and choose *Review diff*.
The view shows the selected reply snapshot, its status, line-numbered unified
hunks, and additions or deletions in the active theme. New files, repeated
changes to one path, failed edits, and omitted history are labeled directly.

- `Tab` selects the next recorded snapshot.
- `Shift+Tab` selects the previous snapshot.
- `Alt+S` switches focus between the review and chat without replacing the
  composer draft.
- `Esc` closes the review.

The extension uses the `diff` package for unified diff generation. It never
runs Git or reads the working tree. If the reply contains a fenced `diff` or
`patch` block for an omitted snapshot, that text is shown separately and is
not presented as recorded file contents.

The package exposes only the public `svarness` extension API.
