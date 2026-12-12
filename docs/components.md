---
title: Components in replies
description:
  Directives (callout, chart, tree, progress, details, usage) a reply
  can contain.
---

# Components in replies

Replies are Markdown (Penguin-Flavoured: `_emphasis_`, `*strong*`,
fenced code, ATX headings, `<https://…>` links). The model can also
place small live components with directives. A leaf is one line,
`::name(key=value)`. A container wraps a Markdown body between
`:::name(key=value)` and `:::`. Quote values with spaces.

| Directive                                     | Example                                           |
| --------------------------------------------- | ------------------------------------------------- |
| `:::callout(kind=info\|tip\|warning\|danger)` | `:::callout(kind=tip)` / `Run the tests.` / `:::` |
| `:::chart(type=bar\|sparkline, title?)`       | body: `- core: 14` lines or a two-column table    |
| `:::tree(title?)`                             | body: nested list, folders end in `/`             |
| `::progress(value, max=100, label?)`          | `::progress(value=3, max=5, label="Steps")`       |
| `:::details(summary)`                         | starts collapsed, left click opens                |
| `::usage(scope=session\|workspace)`           | live totals, re-read after each turn              |

- Bad arguments or an unknown name show `⚠ ::name: <error>` and the
  body, never a crash.
- Components receive data only, never code or HTML.
- `::change` and `::check` are internal: the conversation inserts them
  where a file change or check result happened. Model-written ones
  render as nothing.
- The model's prompt for these is generated from the specs, so the two
  cannot disagree.

Source:
[packages/directives/src/specs.ts](../packages/directives/src/specs.ts),
[packages/markdown/src/policy.ts](../packages/markdown/src/policy.ts),
[packages/ui/src/directive.svelte](../packages/ui/src/directive.svelte).
