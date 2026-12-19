---
'svarness': minor
---

Breaking for extensions: `register_agents`, `register_messaging`, the
sandbox registrations, `on_dispose` and `settings_groups` are removed;
use `api.provide`, `api.provided` and `api.on('dispose', handler)`.
