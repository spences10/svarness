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
bun run eval run --model <provider>/<cheap-model> --model <provider>/<strong-model>
```

- `--model provider/model`: the form `SVARNESS_MODEL` takes. Repeat it
  to compare models; `SVARNESS_MODEL` itself is ignored here.
  Credentials are the ones svarness already has: its `/login` store or
  the provider's API key variable. A model with no credentials stops
  the run before any request is made.
- `--attempts N`: attempts per case and model, default 3.
- `--case name`: run only this case; repeat for several.
- `--cases dir`: a different directory of cases, default
  `packages/eval/cases`.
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

## Add a case

A case is a folder in `packages/eval/cases`:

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
		{ "name": "tests pass", "argv": ["bun", "test"] },
		{ "name": "old name gone", "argv": ["bun", "-e", "..."] }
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
  `fixture/`, e.g. `cmp {case}/fixture/a.js a.js` for "left alone")
  and `{checks}` is `packages/eval/checks`, scripts shared by cases:
  `changed_files.js` (the tree differs from the setup commit only in
  the listed paths), `file_text.js` (a file or the reply has, and does
  not have, given words) and `lines_equal.js` (a file lists exactly
  the given items). Scripts in a case's `checks/` import the model's
  code from the working directory, not from `{case}`.
- `SVARNESS_EVAL_REPLY` in a check's environment is the path of a file
  holding the turn's reply text, kept outside the copy. Use it for
  questions answered in chat (`file_text.js --reply --has word`).
- The fixture is never modified; it is copied for every attempt.
- Fixtures sit under `packages/`, so they are linted and formatted
  with the code: name identifiers in `snake_case`. `bun test` in the
  package only runs `src/`, so a fixture's failing tests do not fail
  the repository's tests.
- `src/run.test.ts` runs every case with a scripted model: add a
  correct change for the new case there, so a check that cannot pass
  or cannot fail is caught offline.

The cases in `packages/eval/cases` cover what a user asks of the
harness: fixing a vaguely reported bug, writing to the path named,
changing the right one of two similar files, answering in chat without
touching files, following a repository's `AGENTS.md`, moving code
between modules, answering a question in a named file, and fixing a
failing command by creating the data it needs.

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
bun run eval compare eval-results/baseline.json eval-results/candidate.json
```

It prints each model's all-pass rate, check rate, tokens and cost
before and after. A model is better when its all-pass rate rose (the
check rate breaks a tie), worse when it fell. Adopt the change if no
model got worse; it is a clear win when every model got better. A gain
on one model only is a per-model setting or is dropped. With 3
attempts over 3 cases a single flip is one run in nine: repeat both
sides or add attempts before trusting a small difference.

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
