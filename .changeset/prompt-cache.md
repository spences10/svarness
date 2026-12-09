---
'svarness': minor
---

Every model request of a session now sends the session id to Pi, which
uses it as OpenAI's prompt cache key and the Codex session header, so
later requests read the start of the prompt from the provider's cache.
A new Prompt cache setting (F2) sets how long the provider keeps it: 5
minutes (default), 1 hour, or Off.
