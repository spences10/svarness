---
'svarness': minor
---

Extensions can use `api.register_redactions` to mask runtime
credentials in logs. Large credentials no longer cause pattern errors
that can reveal other secrets.
