# Homepage reels

`apps/terminal/capture.ts` runs scripted conversations in the terminal
app offline. `recordings/` contains the resulting OpenTUI cell changes
and cursor positions for each scene in `src/frames.ts`. Capture and
playback share the
[recording format and sizes](../../packages/presentation/src/reels.ts).

`src/main.ts` loops one recording and sizes the canvas to the
displayed area in device pixels. Resizing redraws the current frame
even when paused. `src/render.ts` draws the cells using the selected
palette from `src/palette.ts`. At build time `vite.config.ts` renders
the terminal’s `SplashScene` at twice the recording resolution for
each theme and shape. The recording’s block characters remain the
fallback if the image fails to load. The site posts `ReelControl` to
pause or resume. On a tab change, the
[homepage player](../site/src/lib/components/live-reel.svelte) keeps a
snapshot of the outgoing canvas until `src/main.ts` sends `ReelStatus`
after the first draw. For reduced motion it displays the last frame as
a WebP until the visitor presses play.

From the repository root:

```sh
pnpm run reels:capture /absolute/path/to/agent-extension.mjs
pnpm run reels:build    # build into apps/site/static/reels/build/
pnpm run reels:stills   # write WebPs to apps/site/src/lib/reels/
pnpm run reels:play     # check playback in both shapes
```

The site builds the player before building the page
(`apps/site/package.json`). The last two commands use Playwright
Chromium. To see a recording on the site, open
`/reels/build/index.html?scene=components&shape=wide&theme=midnight`.

`public/fonts/` contains WOFF2 subsets of the site's
[JetBrains Mono fonts](../site/src/lib/server/og/fonts/), covering
printable ASCII and the recordings' glyphs.
[SIL Open Font License 1.1](public/fonts/ofl.txt).
