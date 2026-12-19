---
title: Workflows and replays
description:
  Save a replay, see what went wrong, compare cheaper models and reuse
  an approach on similar work. Ask in chat, without slash commands.
---

# Workflows and replays

A _replay_ saves a task to try again. A
[skill](skills.md#save-a-workflow) saves an approach for new tasks.
Ask in the main conversation of a live session. The
[Workflows extension](custom-extensions.md#official-extensions)
provides the replay tools and `/eval`. To compare a team with a single
model and keep the winning approach, see
[Software factories](software-factories.md).

Workflows 0.1.0 expects the host to define its replay tool. Upgrade
Workflows before upgrading to a host that uses
[replay bindings](custom-extensions.md#provide-workflows). Run
`svarness update npm:@svarness/workflows` (add `--project` for a
project installation), then `/reload` and `/eval help`. For a pinned
version,
[reinstall without the pin](custom-extensions.md#install-an-npm-extension).

## Could a cheaper model do this?

Ask after a fix. Advice uses
[existing results](evals.md#read-the-results) without starting a trial
or switching models. Compare cost per pass and time per attempt on the
same tasks. Workspace history alone can't tell you how another model
would do on this task.

## What went wrong?

> What went wrong with the migration? Show the first failure and what
> happened next. Don't change anything.

The [session trace](../packages/app/src/commands/workflow-trace.ts)
can show failed calls. A later successful call doesn't prove the
problem was fixed. You can't resume a live chat at a failed tool call.

## Save a replay

After a fix in a Git project with at least one commit, send a new
message with your test command:

> Save that as a replay called `migration`. Use
> `node --test migration.test.mjs` as the check.

Ask “Which turns can I replay?” to pick an earlier edit that's still
applied. Saving a [case](evals.md#save-a-case-from-a-session) keeps
the prompt, not the whole chat. It doesn't undo the fix or run the
check. Review `.svarness/evals/migration/` for secrets and unrecorded
shell changes. The starting files are an approximation.

> Verify the migration replay. Does the check fail before the fix?

Verification runs setup and checks without a trial model. If the test
already passes, doing nothing would pass too. Verification and trials
need [project trust](trust.md) because commands run as you.

## Compare two models

Ask “Which models can I use?” Replace `provider/fast` with an ID from
the list:

> Preview the migration replay with my current model and
> `provider/fast`. Don't run it yet.

The
[chat tool](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/tool.ts)
takes one case at a time, with one attempt per setup by default.
Preview shows the plan without starting trials. Trials make extra paid
requests. The tool description tells the model to run them only when
you ask.

> Run that comparison now. Which passed, at what cost and how fast?

One attempt is weak evidence. To retry after a tool failure, include
“Record [checkpoints](evals.md#resume-after-a-failed-tool-round) as
`migration-retries`” in the run request. If saved, ask “Preview
`checkpoint-0001` from `migration-retries` with my current model.”

## Optimize a workflow

Ask for a [strategy](evals.md#compare-workflows) or save this example
as `.svarness/strategies/bug-team.json` with your own model IDs:

```json
{
	"name": "bug-team",
	"steps": [
		{ "role": "implement", "model": "provider/fast" },
		{ "role": "review", "model": "provider/strong" }
	]
}
```

> Optimize this workflow. Would skipping the reviewer help? Preview
> the alternatives for `bug-team` on the migration replay first.

Each alternative changes one thing. Check the attempt count before
asking to run them. Include “Save the winner as `migration-helper`” to
create a skill if there's a clear winner.

> Always use that approach for migrations in this project.

This edits a [project skill](skills.md#set-a-project-preference), not
a model setting. To narrow it, say “Only use it for schema
migrations.”
