# Reels

The browser twin's real client (`apps/web`, built by
`@svarness/web/build`) played by a script, for the site to show in an
iframe. No terminal and no model: a fake server stands in for both.

- `src/scenes/index.ts` lists the scenes. Each script implements
  `Scene` from `src/stage/types.ts`. The `twin` scene mirrors the
  scripted conversation into a terminal illustration beside the real
  browser client. The `views` scene loads a prebuilt view from
  `apps/site/static/views/` (`build.ts`).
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

`src/stage/types.ts` uses the browser snapshot from
`@svarness/web/wire`. From the repository root, `pnpm run reels:play`
checks playback, and `pnpm run reels:stills` writes the scene images
for both shapes and all built-in themes to `apps/site/src/lib/reels/`.
