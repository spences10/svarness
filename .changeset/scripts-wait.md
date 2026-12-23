---
'svarness': patch
---

Improve codemode scripts. A script waits up to 60 seconds for a free
worker instead of failing when two are running. The model sees images
returned by the tools a script calls. Extension commands can call
tools that are only exposed to scripts.
