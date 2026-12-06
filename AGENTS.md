# AGENTS.md

Guidance for coding agents working in this repository.

svarness is a coding harness built with Svelte: a terminal app
(`apps/terminal`, OpenTUI) and a browser twin (`apps/web`) over shared
packages (`packages/*`). Start with `README.md` and `docs/*.md`; treat
them as descriptions, not rules (`docs-not-rules`).

## Checks

`bun run check` runs lint, format, type checks and the deterministic
checks in `tools/checks` (file and symbol naming, nested ternaries,
`$effect` use, size limits, package boundaries). `bun run test` runs
every package's tests. Run both after your last edit.

## Repository skills

Skills live in `.agents/skills/<skill>/SKILL.md`. Load the matching
skill before the work:

| Task                                                 | Skill            |
| ---------------------------------------------------- | ---------------- |
| Write, plan or assess any code                       | `whole-project`  |
| Check for drift after a large feature, or on request | `drift-audit`    |
| Commit work                                          | `commit-groups`  |
| Brief subagents, open, review or rebase PRs          | `subagent-prs`   |
| Propose or change a feature, tool, setting or policy | `harness-design` |
| Build or change terminal or browser-twin UI          | `ui-check`       |
| Add, review or exempt a Svelte `$effect`             | `svelte-effects` |
| Read or write docs                                   | `docs-not-rules` |

Skill metadata: `name` matches the folder; `description` is one line,
starts with "Use when", and has `# prettier-ignore` above it. A skill
covers judgment the checks cannot make; if a rule can be checked, add
it to `tools/checks` instead.
