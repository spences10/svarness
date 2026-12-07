---
'svarness': patch
---

Each agent has a session of its own, saved when its turn ends, with
its requests and tool calls logged under it. `/usage` and `#/usage`
include a session's agents, a line each.
