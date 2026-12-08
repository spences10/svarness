---
'svarness': minor
---

`/reload` builds the app again in the terminal it is in and reopens
the session you were in, so the database, settings, credentials, the
guardrails policy and the extensions are opened again without the
process restarting. It waits for a running turn to end and saves the
session first; the browser twin stops with the old app, and `/web`
starts a new one. Code is not reloaded, so a new version needs a
restart.
