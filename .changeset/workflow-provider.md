---
'svarness': minor
---

Extensions can provide `/eval` and workflow advice with
`api.register_workflows`. The shipped Workflows package uses this API.
The host handles case saving, trust checks and replay execution.
