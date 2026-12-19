# AGENTS.md

Guidance for coding agents working in this repository.

svarness is a terminal coding harness built with Svelte and OpenTUI
(`apps/terminal`). `apps/web` serves the read-only observability
dashboard. `apps/reels` plays recorded terminal frames on `apps/site`.
Start with `README.md` and `docs/*.md`; treat them as descriptions,
not rules (`docs-not-rules`).

## Harness restrictions

Do not add, restore or tighten a built-in restriction without explicit
user agreement. This includes restrictions in defaults and tool
schemas. Before proposing one, show the failure and compare Pi. Keep
optional policy in user-controlled extensions. Apply `harness-design`
and `edge-cases` to subagent work too.

## Package boundaries

`packages/domain` owns shared contracts and limits and has no
production dependencies. `packages/rules` owns pure decisions and can
depend only on `@svarness/domain`. Neither imports runtime built-ins
or external packages outside tests (`tools/checks/policy.ts`,
`boundaries.ts`, `externals.ts`).

The terminal and dashboard render different interfaces. Share the
facts and decisions they use, not necessarily the words or controls.
See `.agents/skills/one-source/SKILL.md`.

## Extension ownership

The host owns the public API, loading, shared services and rendering.
`apps/terminal/src/extensions` is host code. `.svarness/extensions`
contains project tooling, not distributed features.

Keep routine extension work in the requested `extensions/<folder>`
package, including its docs and tests. It owns its feature, commands,
settings, policy and dependencies. It consumes the published
`svarness` API, not host source. The host never imports, depends on or
bundles these packages.

Use `extension-boundaries` for ownership decisions. Keep host API
changes separate from feature work. The CLI and extensions can be
versioned and published together (`docs/releases.md`). CI checks
imports, dependencies and isolated builds
(`.github/workflows/ci.yml`).

## Checks

`pnpm run check` checks lint, formatting, types, architecture and
settings defaults. See `tools/checks/boundaries.ts` for source scope
and `tools/checks/drift.ts` for the drift checks.

- UI: keep raw OpenTUI in terminal primitives, put
  renderer-independent logic in packages and name keyboard shortcuts
  on dashboard buttons with `aria-keyshortcuts`.
- Ownership: reuse existing declarations. Share repeated test setup or
  steps, not assertions that catch different failures.
- Changed a default? Run `pnpm run check:defaults:update` and commit
  `tools/checks/defaults-snapshot.json`.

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

| Task                                                 | Skill                  |
| ---------------------------------------------------- | ---------------------- |
| Write, plan or assess any code                       | `whole-project`        |
| Propose, add or review a restriction or special case | `edge-cases`           |
| Add or move a shared type, limit, decision or label  | `one-source`           |
| Simplify tests or remove duplicate test setup        | `test-cleanup`         |
| Check for drift after a large feature, or on request | `drift-audit`          |
| Commit work                                          | `commit-groups`        |
| Brief subagents, open, review or rebase PRs          | `subagent-prs`         |
| Propose or change a feature, tool, setting or policy | `harness-design`       |
| Change an extension, its host API or packaging       | `extension-boundaries` |
| Change terminal UI, dashboard or website reels       | `ui-check`             |
| Add, review or exempt a Svelte `$effect`             | `svelte-effects`       |
| Read or write docs                                   | `docs-not-rules`       |
| Improve the harness from traces and evals            | `harness-evals`        |
| Compare Pi releases with local implementations       | `upstream-review`      |

Skill metadata: `name` matches the folder; `description` is one line,
starts with "Use when", and has `# prettier-ignore` above it. A skill
covers judgment the checks cannot make; if a rule can be checked, add
it to `tools/checks` instead.
