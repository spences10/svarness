# AGENTS.md

Guidance for coding agents working in this repository.

svarness is a coding harness built with Svelte: a terminal app
(`apps/terminal`, OpenTUI) and a browser twin (`apps/web`) over shared
packages (`packages/*`). Start with `README.md` and `docs/*.md`; treat
them as descriptions, not rules (`docs-not-rules`).

## Checks

`pnpm run check` runs lint, format, type checks and the deterministic
checks in `tools/checks` (file and symbol naming, nested ternaries,
`$effect` use, size limits, package boundaries) and the drift checks:

- every `<button>` in `apps/web/src/client` names its key with
  `aria-keyshortcuts`, and the composer and extension page halves have
  none (`buttons.ts`);
- no text of 12 or more characters written in both `apps/terminal` and
  `apps/web` (`shared-text.ts`); words both apps show go in
  `packages/view/src/wording/`;
- no raw renderer element (OpenTUI's `box`, `text`, `scrollbox`;
  HTML's `div`, `button`) in a `.svelte` file of `apps/terminal/src`
  or `apps/web/src/client` outside that app's `primitives/` folder
  (`raw-tags.ts`);
- no `.ts` file in `apps/terminal/src` that imports no OpenTUI or host
  (`node:*`, `process`, `Bun`) code, and none in `apps/web/src/client`
  that uses no DOM or browser API and no `.svelte` component: that is
  logic, and belongs in a package (`renderer-only.ts`);
- no name declared in two packages, or exported from two files
  (`declarations.ts`);
- no new copies of 50 or more tokens in consecutive statements inside
  `.test` or `.spec` blocks, within or across files
  (`test-copies.ts`). Whitespace and comments between tokens do not
  count. Share repeated setup or steps, not assertions that catch
  different failures;
- every default matches `tools/checks/defaults-snapshot.json`
  (`apps/terminal/snapshot-defaults.ts`); after changing one, run
  `pnpm run check:defaults:update` and commit the snapshot.

Existing drift is recorded in `tools/checks/drift-baseline.json`,
which may only shrink (`pnpm run check:drift:lower`; a new check's
debt is first written with `pnpm run check:drift:record`); deliberate
exceptions are listed with a reason in `tools/checks/drift-policy.ts`.

## Testing

- During development, run only the tests relevant to the change.
- Add tests only for behaviour the existing tests don't cover.
- Before merging, confirm `pnpm run check`, `pnpm run test` and
  `pnpm run build` pass once on the final revision. A passing CI run
  counts; don't repeat it locally.

## Repository skills

Skills live in `.agents/skills/<skill>/SKILL.md`. Load the matching
skill before the work:

| Task                                                 | Skill             |
| ---------------------------------------------------- | ----------------- |
| Write, plan or assess any code                       | `whole-project`   |
| Simplify tests or remove duplicate test setup        | `test-cleanup`    |
| Check for drift after a large feature, or on request | `drift-audit`     |
| Commit work                                          | `commit-groups`   |
| Brief subagents, open, review or rebase PRs          | `subagent-prs`    |
| Propose or change a feature, tool, setting or policy | `harness-design`  |
| Build or change terminal or browser-twin UI          | `ui-check`        |
| Add, review or exempt a Svelte `$effect`             | `svelte-effects`  |
| Read or write docs                                   | `docs-not-rules`  |
| Improve the harness from traces and evals            | `harness-evals`   |
| Compare Pi releases with local implementations       | `upstream-review` |

Skill metadata: `name` matches the folder; `description` is one line,
starts with "Use when", and has `# prettier-ignore` above it. A skill
covers judgment the checks cannot make; if a rule can be checked, add
it to `tools/checks` instead.
