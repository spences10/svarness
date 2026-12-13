---
'svarness': patch
---

Drop three unused workspace dependencies: `@svarness/directives`
from `apps/terminal` and `apps/web`, and `@svarness/markdown` from
`packages/app`. Nothing in those packages imports them.
