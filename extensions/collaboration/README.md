# @svarness/collaboration

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/collaboration?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/collaboration)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/spences10/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/spences10/svarness/main/assets/readme-hero.png)](https://svarness.com)

Bring agents and live svarness sessions into a room. Address a
message to one member or the whole room, follow replies and share a
plan. Rooms require the [Agents extension](https://github.com/spences10/svarness/tree/main/extensions/agents).

## Install

```sh
svarness install npm:@svarness/collaboration
svarness install npm:@svarness/agents
```

In an open session, run `/reload`, then `/extensions` to check the installation.

## Rooms

The [entry](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/index.ts) registers `/room` and a messaging provider.
It uses the public `svarness` types, the host's channel store and an
Agents provider. The package owns
[recipient discovery](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/participants.ts),
[delivery](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/delivery.ts), [threads](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/room-feed.ts) and the
[plan format](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/types.ts).

Use `/room release` to create a room and `/room invite` to choose another
session. [Rooms](https://github.com/spences10/svarness/blob/main/docs/agents.md#rooms) use saved session IDs and
a shared state database.

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
