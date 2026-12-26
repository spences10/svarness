---
'@svarness/agents': patch
---

Agent pull requests use the first commit subject written by the agent.
When only an automatic commit exists, the title uses the first line of
the task with known secrets masked, and the description lists the
changed files.
