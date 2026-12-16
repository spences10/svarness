---
name: whole-project
# prettier-ignore
description: Use when writing, planning or assessing any svarness code, to care about the code and the project it goes into and not just chase the goal of the task.
---

# Care about the project as a whole

Care about the code you are writing, not just the goal of the task you
were given. The task is done when its goal is met and the code is
something you would want to maintain. Meeting the goal with code that
leaves the project worse is not done.

Chasing the goal looks like:

- taking the first approach that works without reading the code around
  it;
- a copy, a special case or a new dependency because it is quicker
  than extending what is there;
- changing a test, a limit, a size baseline or a check so that it
  passes, instead of fixing what it caught;
- patching the symptom where it shows, not the cause where it is;
- stopping when it works, with the mess left for whoever is next.

If the goal can only be met by making the code worse, stop and say so,
with what you would do instead.

## Before recommending anything

1. Read `AGENTS.md`, list `.agents/skills/`, and read each skill whose
   description fits the work. This applies to an assessment too, not
   only to building.
2. Read the doc for the area (`docs/*.md`) and the issue for it, as a
   description to check against the code
   (`.agents/skills/docs-not-rules/SKILL.md`).
3. Find what svarness already has that does part of the job, in both
   apps and every package, and what Pi (`@earendil-works/pi-*`)
   already provides (`.agents/skills/harness-design/SKILL.md`).
   Compare it with what you would bring in, and say why if you bring
   it in anyway.

## While building

- When `review_architecture` is available, use it before adding or
  moving code. Give the proposed path and words for the behaviour.
  Read the likely owners and callers. Check whether related files
  belong in one folder. A name match alone is not a shared rule.
- If an edit hits a size limit, review the responsibility being added
  and the code it displaces. Check the destination too. Removing
  spacing or comments to make room does not address the finding.
- _Fit, don't bolt on._ Reuse the terminal components in `packages/ui`
  and presentation helpers in `packages/presentation` where they fit.
  The dashboard uses HTML and its own controls.
- _Put it where it belongs._ Look for a contract or limit in
  `packages/domain` and a pure decision in `packages/rules` before
  adding either to a caller. Keep renderer and host details out of
  both. See `AGENTS.md` for the package boundaries and
  `.agents/skills/one-source/SKILL.md` for choosing an owner.
- _Replace, don't sit beside._ If it supersedes something, remove that
  or name it in the plan as staying.
- _Terminal first._ The terminal owns the session and its commands.
  `/observability` is a separate, read-only dashboard. Check the UI
  that changed (`.agents/skills/ui-check/SKILL.md`).
- _Follow it to the edges._ Find what lists or describes the thing you
  changed and update it: `docs/*.md` (`apps/terminal/src/docs.test.ts`
  checks commands, settings and their defaults, and `/tools`), the
  README, the demo tour (`packages/app/src/demo/`), the system
  prompt's capability text, settings, tests and the changeset.

Caring about the whole is not a licence to widen the task: a problem
outside the agreed scope is reported or logged as an issue, not fixed
on the way past.

## Before reporting done

- Read the diff as the person who maintains it next. Remove what is
  not needed.
- Follow the testing guidance in `AGENTS.md`.
- Check changed terminal UI at narrow and wide widths. For browser
  changes, check the affected dashboard or website pages.
- Say what was not done or not checked.
