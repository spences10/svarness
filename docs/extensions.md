---
title: Extensions in the terminal app
tags: [extensions, contributing]
---

# Extensions in the terminal app

Extension files and installed packages use the same
[HarnessApi](../packages/domain/src/harness-api/index.ts) and
[registry](../apps/terminal/src/extensions/user/registry.ts). The
[build](../apps/terminal/build.ts) publishes the types with
`svarness`. See [Custom extensions](custom-extensions.md) for the API
and [Extension examples](extension-examples.md) for copyable tool
rules.

## Startup and reload

The [terminal](../apps/terminal/src/extensions/index.ts) loads
extensions in live sessions. The offline demo does not load
extensions. The
[file loader](../apps/terminal/src/extensions/user/index.ts) checks
switches by absolute path for loose files and by scope, package name
and relative path for
[npm entries](custom-extensions.md#install-an-npm-extension). Only
trusted projects supply extensions automatically.

[FileRegistrations](../packages/app/src/extensions/registrations.ts)
collects each file's contributions. The terminal registry publishes
those contributions together when setup succeeds. `UserSlot.info()`
passes
[registered skill directories](custom-extensions.md#ship-skills-with-an-extension)
to [skill discovery](../packages/model/src/context/agent/context.ts).
`session_commands` combines core commands with the registered
commands. The host
[provides /extensions](../apps/terminal/src/extensions/index.ts).
Packages register their own commands when loaded.

Once the terminal is attached and initial setup finishes, the registry
calls `ready` handlers. Later files get `ready` after their own setup.
`/reload` disposes the registry and reopens the session with the saved
switches.

## Terminal integration

The [live session](../apps/terminal/src/live-model.ts) connects
settings, conversations and tools. The
[registry](../apps/terminal/src/extensions/user/registry.ts) exposes
[session handles](custom-extensions.md#use-the-current-session) and
[child conversations](custom-extensions.md#child-conversations).
Extensions register their own tools and UI and
[share values](custom-extensions.md#share-values-between-extensions)
without a host registry of feature names.

Extensions describe prompts and use
[composer methods](../apps/terminal/src/extensions/composer.ts). The
terminal
[creates panels](../apps/terminal/src/extensions/extension.ts),
[queues them](../apps/terminal/src/extensions/panel-queue.svelte.ts)
and owns the renderer.

The [tool runner](../packages/model/src/tools/extra.ts) passes the
model’s arguments to `run`. To opt into schema validation, use a
[checked tool](custom-extensions.md#handle-tools-and-results). Model
results include up to 32,000 characters of text. For tools that return
images, it skips any image over 7 million base64 characters and adds a
note to the result.
