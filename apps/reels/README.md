# Reels

The browser twin's real client (`apps/web`, built by
`@svarness/web/build`) played by a script, for the site to show in an
iframe. No terminal and no model: a fake server stands in for both.

- `src/scenes/<name>/scene.ts` exports `scene: Scene`
  (`src/stage/types.ts`): a script that asks and replies.
- `src/stage/fake-server.ts` replaces the page's `EventSource` and
  `fetch`: the page's `/events` stream and `POST /action`.
- `src/stage/director.ts` is what a script can do: `ask` (types into
  the real composer and presses Enter), `reply` (streams text in),
  `wait`, `clear`. With `?still` it shows the end and stops. The site
  pauses and resumes a reel by posting a `ReelControl`
  (`src/stage/frames.ts`) to its frame, and owns reduced motion: it
  shows the still and plays a reel only when asked.
- `src/stage/main.ts` plays `?scene=<name>&theme=<theme>` in a loop.

```sh
pnpm run --filter @svarness/reels build   # into apps/site/static/reels/build/
```

The site's `build` runs it first. Open
`/reels/build/index.html?scene=components&theme=midnight` on the
site's dev or preview server to watch one.

`src/stage/types.ts` aliases `Snapshot` as `ReelSnapshot` and
`WireMessage` as `ReelMessage`. Both types come from
`@svarness/web/wire` (`apps/web/src/wire/index.ts`).
