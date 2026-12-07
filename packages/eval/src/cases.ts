import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';

const argv_schema = v.pipe(v.array(v.string()), v.minLength(1));

const case_schema = v.object({
	prompt: v.pipe(v.string(), v.minLength(1)),
	setup: v.optional(v.array(argv_schema), []),
	checks: v.pipe(
		v.array(
			v.object({
				name: v.pipe(v.string(), v.minLength(1)),
				argv: argv_schema,
			}),
		),
		v.minLength(1),
	),
});

export type EvalCheck = { name: string; argv: readonly string[] };

export type EvalCase = {
	name: string;
	// The case's folder, for `{case}` in a check's argv.
	dir: string;
	// The files the model starts from; copied, never edited.
	fixture: string;
	prompt: string;
	// Run in the copy, in order, before the turn.
	setup: readonly (readonly string[])[];
	checks: readonly EvalCheck[];
};

async function load_case(root: string, name: string) {
	const dir = join(root, name);
	const fixture = join(dir, 'fixture');

	const parsed = v.safeParse(
		case_schema,
		JSON.parse(await readFile(join(dir, 'case.json'), 'utf8')),
	);

	if (!parsed.success)
		throw new Error(
			`${name}/case.json: ${parsed.issues.map((i) => i.message).join('; ')}`,
		);

	if (!(await stat(fixture)).isDirectory())
		throw new Error(`${name}: fixture is not a directory.`);

	const names = parsed.output.checks.map((c) => c.name);

	if (new Set(names).size !== names.length)
		throw new Error(`${name}/case.json: check names must differ.`);

	return { name, dir, fixture, ...parsed.output } satisfies EvalCase;
}

/**
 * The cases in a directory: one folder each, holding `case.json` and a
 * `fixture/` folder. `only` keeps the named cases.
 */
export async function load_cases(
	root: string,
	only?: readonly string[],
): Promise<EvalCase[]> {
	const entries = await readdir(root, { withFileTypes: true });

	const names = entries
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.filter((name) => !only?.length || only.includes(name))
		.sort();

	const missing = (only ?? []).filter(
		(name) => !names.includes(name),
	);

	if (missing.length)
		throw new Error(`No such case: ${missing.join(', ')}.`);

	if (!names.length) throw new Error(`No cases in ${root}.`);

	return Promise.all(names.map((name) => load_case(root, name)));
}
