# Collaboration

The [entry](src/index.ts) registers `/room` and a messaging provider.
It uses the public `svarness` types, the host's channel store and an
Agents provider. The package owns
[recipient discovery](src/participants.ts),
[delivery](src/delivery.ts), [threads](src/room-feed.ts) and the
[plan format](src/types.ts).

Load both built entries in the same session:

```sh
svarness -e ../agents/dist/extension.mjs -e ./dist/index.mjs
```

Use `/room release` to create a room and `/room invite` to choose another
session. [Rooms](../../docs/agents.md#rooms) use saved session IDs and
a shared state database.

[Build and test with the packed CLI](../README.md)
