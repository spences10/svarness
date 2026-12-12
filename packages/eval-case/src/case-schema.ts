import { join } from 'node:path';
import * as v from 'valibot';

/** The case folders of a project: `.svarness/evals/<name>/`. */
export const cases_folder = (workspace: string) =>
	join(workspace, '.svarness', 'evals');

export const argv_schema = v.pipe(
	v.array(v.string()),
	v.minLength(1),
);

// A commit-ish, not an option for git.
export const commit_schema = v.pipe(
	v.string(),
	v.regex(/^[^-\s]\S*$/),
);

const case_fields = {
	prompt: v.pipe(v.string(), v.minLength(1)),
	fixture_defaults: v.optional(
		v.picklist(['typescript', 'typescript-node-test']),
	),
	base: v.optional(
		v.object({
			commit: commit_schema,
			patch: v.optional(v.pipe(v.string(), v.minLength(1))),
		}),
	),
	setup: v.optional(v.array(argv_schema), []),
};

const check_schema = v.object({
	name: v.pipe(v.string(), v.minLength(1)),
	argv: argv_schema,
});

/** `case.json` as `load_cases` reads it: at least one check. */
export const case_schema = v.object({
	...case_fields,
	checks: v.pipe(v.array(check_schema), v.minLength(1)),
});

/**
 * `case.json` as `/eval save` may write it: the same, except that a
 * case with no check yet is written for the user to complete.
 */
export const draft_schema = v.object({
	...case_fields,
	checks: v.array(check_schema),
});

export type CaseFile = v.InferInput<typeof draft_schema>;
