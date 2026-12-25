---
'svarness': minor
---

Code Mode now returns structured workspace results. Update scripts
that parse text: use `.entries` and `.truncated` on listings, read
each context search hit's `.id`, and check `.exit_code` and
`.timed_out` before using a command's `.output`. A nonzero exit
returns data instead of rejecting. Direct calls and read-only view
scripts still return text.
