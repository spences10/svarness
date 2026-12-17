# Collaboration

The [entry](src/index.ts) registers `/room` and a messaging provider.
It uses the public `svarness` types, the host's channel store and an
Agents provider. The package owns
[recipient discovery](src/participants.ts),
[delivery](src/delivery.ts), [threads](src/room-feed.ts) and the
[plan format](src/types.ts).

## Standalone checks

Copy `src/`, `README.md` and `package.json` to a fresh directory. With
Node 26.4 or later:

```sh
pnpm install
pnpm test
pnpm run build
pnpm pack
```

Install a CLI with `register_messaging` in the parent directory for
`pnpm run check:api`. On a CLI without the shipped packages, load
built entries directly:

```sh
svarness -e ../agents/dist/extension.mjs -e ./dist/index.mjs
```

Open `/room release`, use `/room invite` to choose another session,
and follow shared posts with `/room history`. See `/room plan edit`
for assignments and decisions. Sessions share a room when they use the
same state database and were invited by saved session ID.
