---
'svarness': minor
---

Compact the conversation in the middle of a long turn, not only after
it. If the provider says a request does not fit the context window,
compact and send it again. A turn that is too long keeps its request
and latest tool calls. `/compact` can shorten it too.
