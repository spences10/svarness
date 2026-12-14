---
name: ui-check
# prettier-ignore
description: Use when building or changing the terminal UI, observability dashboard or website reels, to check the affected screens before calling it done.
---

# Checking UI in the terminal, dashboard and reels

Check the affected UI running. Tests and `pnpm run check` cannot see a
dead click target or an overlapping box. Say what you could not check.

## Terminal

Use `pnpm run start --demo` or OpenTUI test renders at narrow and wide
widths (`apps/terminal/src/demo-tour.test.ts`).

- Use the terminal's OpenTUI primitives
  (`apps/terminal/src/primitives/`, `tools/checks/raw-tags.ts`).
  Chevrons expand, pin controls act, links open and paths resolve.
- Markdown renders without stray markers in headers, thinking or tool
  output. Tables and borders survive wrapping. Long output clears the
  scrollbar; scrolling up pauses following and offers a way back.
- Actions have a key or command and a visible hint. Check for clashes
  with the key handler in `apps/terminal/src/app.svelte` and the
  OpenTUI textarea bindings.
- Check the demo tour (`packages/app/src/demo/`) and the relevant
  docs.

## Observability dashboard

Open `/observability` in a new tab and close it afterwards, or run
`pnpm --filter svarness run test:browser`. Check the affected reports
or trace, including keyboard controls and live updates. The dashboard
reads the log; it does not operate the session. Use native HTML and
verify each button's `aria-keyshortcuts` matches the key that works
(`tools/checks/buttons.ts` checks the attribute, not the behaviour).

If both interfaces show a figure, compare it for the same recorded
input. Check the underlying contract or calculation, not identical
phrasing or layout (`.agents/skills/one-source/SKILL.md`).

## Website reels

If a change affects a recorded scene, see `apps/reels/README.md` for
capture and playback. Check the wide and tall layouts, theme changes,
pause, replay and reduced motion on the site.
