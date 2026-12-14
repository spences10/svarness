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

- If the model opens a container with two colons instead of three, the
  renderer recovers it when a `:::` line arrives before the next
  directive. The saved text stays unchanged. Without a closing line,
  the warning appears when the reply ends
  ([reply-containers.ts](../packages/ui/src/reply-containers.ts)).
- Bad arguments or an unknown name show `⚠ ::name: <error>` and the
  body, never a crash.
- Components receive data only, never code or HTML.
- `::change` marks a file change. In saved replies, `::check` marks a
  recorded check result. Both are internal; model-written ones render
  as nothing.
- The model's prompt for these is generated from the specs, so the two
  cannot disagree.

## Built-in commands

Command results can use the same public directives as replies. A
[notice](../packages/presentation/src/notice.ts) can mix text lines
with blocks containing `directive`, `args` and an optional `body`
(literal text or a list of strings).
[The renderer](../packages/ui/src/notice-node.ts) does not parse names
or command output as Markdown. See
[`/usage`](../packages/app/src/usage-text.ts) for charts, progress
bars and expandable details.

Source:
[packages/directives/src/specs.ts](../packages/directives/src/specs.ts),
[packages/markdown/src/policy.ts](../packages/markdown/src/policy.ts),
[packages/ui/src/directive.svelte](../packages/ui/src/directive.svelte).
