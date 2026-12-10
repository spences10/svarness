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

- **Fit, don't bolt on.** Another project is a reference for ideas.
  Use svarness's components (`packages/ui`, `packages/view`), theme
  and wording.
- **Put it where it belongs**, in the package that owns it, even when
  another place is quicker. `pnpm run check` enforces the package
  boundaries.
- **Replace, don't sit beside.** If it supersedes something, remove
  that or name it in the plan as staying.
- **Both screens.** A feature in the terminal has its browser-twin
  counterpart, and the other way round
  (`.agents/skills/ui-check/SKILL.md`). A core command declares its
  twin way in `commands.ts`, and
  `apps/terminal/src/commands/parity.test.ts` fails without it
  (`docs/extensions.md`).
- **Follow it to the edges.** Find what lists or describes the thing
  you changed and update it: `docs/*.md`
  (`apps/terminal/src/docs.test.ts` checks commands, settings and
  their defaults, and `/tools`), the README, the demo tour
  (`packages/app/src/demo/`), the system prompt's capability text,
  settings, tests and the changeset.

Caring about the whole is not a licence to widen the task: a problem
outside the agreed scope is reported or logged as an issue, not fixed
on the way past.

## Before reporting done

- Read the diff as the person who maintains it next. Remove what is
  not needed.
- Run `pnpm run check`, `pnpm run test` and `pnpm run build`. For UI,
  look at it in the terminal, at a narrow and a wide width, and in
  `/web` at desktop widths (the page is only used on the same machine,
  not on a phone).
- Say what was not done or not checked.
