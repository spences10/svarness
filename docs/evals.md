---
title: Evals
description:
  Measure a harness change over repeated runs, per check and per
  model.
---

# Evals

`packages/eval` measures a harness change. The model stays fixed, the
harness changes, and each side is judged over repeated runs: which
checks passed, whether the whole task passed, and what it cost in
tokens and dollars. It is a developer tool: the published `svarness`
package does not depend on it.

**Real runs call your model providers and bill your account.** Each
run is a full tool loop with several model requests, and there is one
run per case, attempt and model. Start with one case, one attempt and
a cheap model.

## Run

```sh
pnpm run eval run --model <provider>/<cheap-model> --model <provider>/<strong-model>
```

- `--model provider/model`: the form `SVARNESS_MODEL` takes. Repeat it
  to compare models; `SVARNESS_MODEL` itself is ignored here.
  Credentials are the ones svarness already has: its `/login` store or
  the provider's API key variable. A model with no credentials stops
  the run before any request is made.
- `--attempts N`: attempts per case and model, default 3.
- `--case name`: run only this case; repeat for several.
- `--cases dir`: a different directory of cases, default
  `packages/eval/cases/tuning`. `--cases packages/eval/cases/held-out`
  runs the held-out suite (see Suites).
- `--out file`: results file, default `eval-results/<time>.json`
  (git-ignored).
- `--rounds N` and `--timeout seconds`: limits for one turn, defaults
  in `packages/eval/src/run.ts` and `cli.ts`.
- `--thinking level`: the thinking level for every model.
- `--keep`: keep each run's temp directory to see what the model left.

Each run copies the case's fixture to a fresh temp directory and sends
the prompt through the conversation loop in `packages/core` with the
model from `packages/model`, the workspace tools and shell from
`packages/local`, in auto edit mode and with no UI
(`packages/eval/src/run.ts`). Commands the model runs there are real
commands run as you. Then each check runs in that directory. A turn
that throws, or runs past the round limit or time limit, is recorded
in the run's `error` and its checks still run on what it left.

Runs go one at a time, models in the order given.

## Suites

The cases are split in two directories, and each is a suite (`--suite`
defaults to the directory's name):

- `packages/eval/cases/tuning`: what `pnpm run eval run` runs. Use it
  while developing a harness change.
- `packages/eval/cases/held-out`: not run while developing. Run it
  once, before adopting a change, with the same models and attempts as
  its baseline on `main`:

```sh
pnpm run eval run --cases packages/eval/cases/held-out --model <provider>/<model> --out eval-results/held-out-candidate.json
```

Adopt the change only if the held-out comparison agrees with the
tuning one (`pnpm run eval compare`). A gain on the tuning suite alone
may only fit the cases it was tuned on. Put a new case in `tuning`,
and move one to `held-out` only before any change has been tuned
against it.

## Add a case

A case is a folder in `packages/eval/cases/tuning` or
`packages/eval/cases/held-out`:

```
cases/<name>/
	case.json
	fixture/        the files the model starts from
	checks/         optional: scripts the checks run, out of the model's sight
```

`case.json`:

```json
{
	"prompt": "What the user asks.",
	"setup": [["git", "init", "-q"]],
	"checks": [
		{ "name": "tests pass", "argv": ["node", "--test"] },
		{ "name": "old name gone", "argv": ["node", "-e", "..."] }
	]
}
```

- Each check is one criterion: an argv list (no shell, like `/check`)
  run in the temp directory; exit code 0 passes. Prefer checks that
  cannot be met by editing the test: a second check that the tests are
  unchanged, or one that runs the code itself.
- `setup` is optional: argv lists run in order in the copy before the
  turn, for what a fixture cannot ship (a `.git` directory, so a check
  can see what the model changed). A setup command that fails ends the
  attempt with an `error`; the checks still run.
- In a check's argv, `{case}` is the case's folder (for `checks/` and
  `fixture/`, e.g. `cmp {case}/fixture/a.ts a.ts` for "left alone"),
  `{checks}` is `packages/eval/checks`, scripts shared by cases:
  `changed-files.js` (the tree differs from the setup commit only in
  the listed paths), `file-text.js` (a file or the reply has, and does
  not have, given words) and `lines-equal.js` (a file lists exactly
  the given items), and `{bin}` is the repository's
  `node_modules/.bin`. Checks run in a temp copy with no
  `node_modules`, so a check reaches the repository's tools through
  `{bin}`. Scripts in a case's `checks/` import the model's code from
  the working directory, not from `{case}` (`expand_tokens` in
  `packages/eval/src/run.ts`).
- Every case with TypeScript has a type check and a lint check:

  ```json
  { "name": "types check", "argv": ["{bin}/tsc", "--noEmit", "-p", ".", "--typeRoots", "{bin}/../@types"] }
  { "name": "lint clean", "argv": ["{bin}/vp", "lint", "-c", ".oxlintrc.json", "--deny-warnings", "."] }
  ```

  The fixture ships `tsconfig.json` (strict), `.oxlintrc.json` and a
  `package.json` (`vp lint` needs a package to run in; there is no
  standalone oxlint binary in `node_modules/.bin`, so it is `vp`'s,
  the one `pnpm run lint` uses). `--typeRoots` points the copy at the
  repository's `@types/node`, for `node:test`. A case where the
  obvious change passes `node --test` but not these checks
  (`add-shape-variant`, `find-user-email`, `drop-unused-import`) shows
  a model that skipped them as a failed check. `report-to-named-path`
  has no TypeScript, so it has neither.

- `SVARNESS_EVAL_REPLY` in a check's environment is the path of a file
  holding the turn's reply text, kept outside the copy. Use it for
  questions answered in chat (`file-text.js --reply --has word`). The
  runner passes it to each check as that check's own environment
  (`env` in `run_check`, `packages/local/src/check.ts`), not through
  `process.env`.
- The fixture is never modified; it is copied for every attempt.
- Fixtures sit under `packages/`, so they are formatted with the code
  and name identifiers in `snake_case`. They are not linted, and the
  root `tsconfig.json` leaves them out of its type check, because a
  fixture can be wrong on purpose (`vite.config.ts`, `tsconfig.json`).
  `pnpm run test` only runs `src/`, so a fixture's failing tests do
  not fail the repository's tests.
- `src/run.test.ts` runs every case with a scripted model: add a
  correct change for the new case in `src/solutions.ts`, so a check
  that cannot pass or cannot fail is caught offline.
  `src/checks.test.ts` holds the tests for individual checks.

The cases cover what a user asks of the harness: fixing a vaguely
reported bug, writing to the path named, changing the right one of two
similar files, answering in chat without touching files, following a
repository's `AGENTS.md`, moving code between modules, answering a
question in a named file, fixing a failing command by creating the
data it needs, and changes where the tests pass but the type check or
lint can still fail.

## Read the results

The console prints one row per model; the JSON file keeps every run.

- `all-pass`: share of runs where every check passed.
- `checks`: share of all checks, pooled across runs, that passed.
- `rounds`, `input tok`, `output tok`, `cost`: means per run. Cost is
  the provider's price as the model layer reports it (`RequestRecord`
  in `packages/core/src/contracts.ts`).

Per run, the file has the case, attempt, model, each check's outcome,
`passed` (all checks), rounds, input, output, cache read and cache
write tokens, `cost_usd`, `duration_ms` and `error` (`results_schema`
in `packages/eval/src/results.ts`).

## Compare a harness change

Run the baseline on the current harness, change the harness, run again
with the same models, attempts and cases:

```sh
pnpm run eval compare eval-results/baseline.json eval-results/candidate.json
```

It prints each model's all-pass rate, check rate, tokens and cost
before and after. A model is better when its all-pass rate rose (the
check rate breaks a tie), worse when it fell. Adopt the change if no
model got worse; it is a clear win when every model got better. A gain
on one model only is a per-model setting or is dropped. With 3
attempts over 3 cases a single flip is one run in nine: repeat both
sides or add attempts before trusting a small difference.

## Improve the harness automatically

```sh
pnpm run eval improve --model fireworks/accounts/fireworks/models/deepseek-v4p1-flash \
  --confirm openai-codex/gpt-6.2-astra
```

svarness proposes a harness change and a gate decides whether to keep
it (`packages/eval/src/improve.ts`, `improve-live.ts`):

1. Baseline: the tuning and held-out suites on `--model` (and the
   tuning suite on `--confirm`) in a detached git worktree of `--base`
   (default `main`).
2. Evidence: each failed tuning run's last tool calls and errors, read
   from its trace.
3. Up to `--rounds` (default 5) rounds. Each round makes a worktree on
   a new branch `improve/<run>-<n>` and runs one headless svarness
   turn there as the proposer (`--model`, or `--proposer`), given the
   evidence, the rejected changes so far, and
   `.agents/skills/harness-evals/SKILL.md`.
4. The gate, in the worktree, stopping at the first failed step: a
   change was made; `pnpm run check`; `pnpm run test`; the tuning
   suite on `--model` with more all-pass runs and no check passing
   fewer times (`tuning_gate` in `gate.ts`); the held-out suite not
   worse; the tuning suite on `--confirm` not worse.
5. The first change that passes is committed on its branch and opened
   as a pull request (`--local` keeps the branch and opens none). A
   dropped round's worktree and branch are deleted.

The summary goes to `eval-results/improve-<time>.md`: each round's
pattern, gate steps, cost, and the proposer's own tool errors and turn
errors (svarness problems found by dogfooding). Its sessions are in
the observability log under suite `proposer`. Cost counts `--model`
runs and the proposer; `--confirm` runs are not counted.

## Trace a run

Each attempt's tool calls and model requests are written to the
observability log (`packages/observability`, `docs/observability.md`),
redacted the same way as a live session's: likely secrets, and the
keys in the credential file (`packages/eval/src/observe.ts`). The
terminal's recording wrapper, `observe_model`, is shared from that
package.

- Default: svarness's `state.db`, so the events sit beside your own
  sessions and any view over the log shows eval runs. `--db file`
  writes to that file instead, for a run you want to keep apart; the
  file is created with the same schema.
- Labels go in the `eval_runs` table, one row per attempt keyed by
  `session_id`: `eval_run_id` (one per `run` command), `suite`,
  `case_name`, `attempt` and `model`. A table, not event columns,
  because the labels belong to the session and repeating them on every
  event row would change the table every session writes. Join it to
  `events` on `session_id`. Rows are pruned with the events' age
  limit.
- `--suite name` sets the suite label; the default is the name of the
  cases directory.
- Each attempt has its own `session_id` (a UUID), stored in the run's
  record in the results file. Results files from before this have no
  `session_id`; `compare` reads them as before.
- The run's workspace in the log is the case's fixture directory, not
  the temp directory.

```sh
sqlite3 ~/.local/state/svarness/state.db \
  "SELECT l.case_name, l.attempt, e.tool_name, e.error_text
   FROM events e JOIN eval_runs l USING (session_id)
   WHERE l.eval_run_id = '<id>' AND e.is_error = 1"
```

The run id is printed at the end of `run`.
