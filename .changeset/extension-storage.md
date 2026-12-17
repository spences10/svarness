---
'svarness': minor
---

Extensions can save nonsecret JSON with `ctx.storage.get`,
`ctx.storage.set` and `ctx.storage.delete`. Each entry keeps its own
values across package updates.
