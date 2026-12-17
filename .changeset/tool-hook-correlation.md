---
'svarness': minor
---

Tool hooks can match a call to its result using `ctx.call_token` as a
`WeakMap` key. Each listener still receives its own copy of the input.
