---
'svarness': patch
---

Keep tool calls and results across live chat turns until compaction.
Include them in `/context` and in the model's summary request without
saving raw tool messages in session history.
