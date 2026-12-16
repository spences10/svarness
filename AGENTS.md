# AGENTS.md

Guidance for coding agents working in this repository.

svarness is a terminal coding harness built with Svelte and OpenTUI
(`apps/terminal`). `apps/web` serves the read-only observability
dashboard. `apps/reels` plays recorded terminal frames on `apps/site`.
Start with `README.md` and `docs/*.md`; treat them as descriptions,
not rules (`docs-not-rules`).

## Package boundaries

`packages/domain` owns shared contracts and limits and has no
production dependencies. `packages/rules` owns pure decisions and can
depend only on `@svarness/domain`. Neither imports runtime built-ins
or external packages outside tests (`tools/checks/policy.ts`,
`boundaries.ts`, `externals.ts`).

The terminal and dashboard render different interfaces. Share the
facts and decisions they use, not necessarily the words or controls.
See `.agents/skills/one-source/SKILL.md`.

## Checks

`pnpm run check` runs lint, format, type checks and the deterministic
checks in `tools/checks` (file and symbol naming, nested ternaries,
`$effect` use, size limits, package boundaries) and the drift checks:

- every dashboard `<button>` in `apps/web/src` names its key with
  `aria-keyshortcuts` (`buttons.ts`);
- raw OpenTUI elements in `apps/terminal/src` belong in `primitives/`;
  dashboard HTML is outside this check (`raw-tags.ts`);
- production `.ts` files in `apps/terminal/src` and
  `apps/web/src/client` use their renderer, host or a `.svelte`
  component. Declarations and terminal primitives are excluded. Logic
  that needs none of these belongs in a package (`renderer-only.ts`);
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
| Propose, add or review a special case                | `edge-cases`      |
| Add or move a shared type, limit, decision or label  | `one-source`      |
| Simplify tests or remove duplicate test setup        | `test-cleanup`    |
| Check for drift after a large feature, or on request | `drift-audit`     |
| Commit work                                          | `commit-groups`   |
| Brief subagents, open, review or rebase PRs          | `subagent-prs`    |
| Propose or change a feature, tool, setting or policy | `harness-design`  |
| Change terminal UI, dashboard or website reels       | `ui-check`        |
| Add, review or exempt a Svelte `$effect`             | `svelte-effects`  |
| Read or write docs                                   | `docs-not-rules`  |
| Improve the harness from traces and evals            | `harness-evals`   |
| Compare Pi releases with local implementations       | `upstream-review` |

Skill metadata: `name` matches the folder; `description` is one line,
starts with "Use when", and has `# prettier-ignore` above it. A skill
covers judgment the checks cannot make; if a rule can be checked, add
it to `tools/checks` instead.
