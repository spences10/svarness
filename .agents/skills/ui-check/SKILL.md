---
name: ui-check
# prettier-ignore
description: Use when building or changing svarness UI in the terminal (apps/terminal) or the browser twin (apps/web), to check it in both before calling it done.
---

# Checking UI in the terminal and the browser twin

A UI change is not done until it has been seen running. Tests and
`pnpm run check` cannot see a dead click target or an overlapping box.

## How

- Terminal: `pnpm run start`, or OpenTUI test renders
  (`apps/terminal/src/*.test.ts`) for layout at fixed widths. Check a
  narrow and a wide terminal.
- Browser twin: `/web` from the running terminal; use a new tab and
  close it afterwards. Avoid triggering browser dialogs. Check it at
  desktop widths only: the page works on the same machine, so nobody
  opens it on a phone.
- If you cannot run it, say so and add the check to the tracking issue
  for the user.

## What to look for

- Anything that looks clickable works: chevrons expand, × and pin
  controls act, links open (resolve file links to absolute paths).
- Markdown renders: no raw `**` or backticks leaking into headers,
  thinking or tool output.
- Long output: boxes clear the scrollbar, tables fit or wrap with
  intact borders, a jump-to-bottom hint appears when scrolled up, and
  scrolling and resizing stay smooth.
- No button for what a key or drag-and-drop already does: the browser
  twin is the terminal's twin, so Send, Attach and Steer were removed
  (#21, #45). Name the key in the placeholder or a hint instead.
  `pnpm run check` fails on a browser-twin button without
  `aria-keyshortcuts` and on any button in the composer or an
  extension's page half (`tools/checks/buttons.ts`); whether the key
  it names really does the same is yours to check.
- Every action has a key or command and a visible hint; keys do not
  clash with existing ones (`apps/terminal/src/app.svelte` key
  handler, the OpenTUI textarea bindings).
- The terminal and the browser twin show the same feature
  (`docs/web.md`). Text both show comes from
  `packages/view/src/wording/`: `pnpm run check` fails on the same
  text written in both apps (`tools/checks/shared-text.ts`), but not
  on wording that already differs.
- The demo tour (`packages/app/src/demo.ts`) and `docs/` mention the
  new behaviour.
