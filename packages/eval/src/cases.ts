import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';

const argv_schema = v.pipe(v.array(v.string()), v.minLength(1));

// A commit-ish, not an option for git.
const commit_schema = v.pipe(v.string(), v.regex(/^[^-\s]\S*$/));

const case_schema = v.object({
	prompt: v.pipe(v.string(), v.minLength(1)),
	base: v.optional(
		v.object({
			commit: commit_schema,
			patch: v.optional(v.pipe(v.string(), v.minLength(1))),
		}),
	),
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

/**
 * What the model starts from: a `fixture/` folder, copied, never
 * edited; or a commit of the project's own repository, checked out
 * in a worktree, with an optional patch from the case's folder
 * applied on top.
 */
export type CaseStart =
	| { kind: 'fixture'; dir: string }
	| { kind: 'base'; commit: string; patch?: string };

export type EvalCase = {
	name: string;
	// The case's folder, for `{case}` in a check's argv.
	dir: string;
	start: CaseStart;
	prompt: string;
	// Run in the copy, in order, before the turn: the cases directory's
	// `defaults.json` setup first, then the case's own.
	setup: readonly (readonly string[])[];
	checks: readonly EvalCheck[];
};

const defaults_schema = v.object({
	setup: v.optional(v.array(argv_schema), []),
});

/** `defaults.json` in a cases directory: setup every case runs first. */
async function load_defaults(root: string) {
	const file = join(root, 'defaults.json');

	if (!(await stat(file).catch(() => undefined))?.isFile())
		return { setup: [] };

	const text = await readFile(file, 'utf8');

	const parsed = v.safeParse(defaults_schema, JSON.parse(text));

	if (!parsed.success)
		throw new Error(
			`defaults.json: ${parsed.issues.map((i) => i.message).join('; ')}`,
		);

	return parsed.output;
}

const is_directory = async (path: string) =>
	(await stat(path).catch(() => undefined))?.isDirectory() ?? false;

async function case_start(
	dir: string,
	name: string,
	base: v.InferOutput<typeof case_schema>['base'],
): Promise<CaseStart> {
	const fixture = join(dir, 'fixture');
	const has_fixture = await is_directory(fixture);

	if (has_fixture && base)
		throw new Error(
			`${name}: has both fixture/ and "base"; a case has one.`,
		);

	if (base) {
		const patch = base.patch && join(dir, base.patch);

		if (
			patch &&
			!(await stat(patch).catch(() => undefined))?.isFile()
		)
			throw new Error(`${name}: patch ${base.patch} is not a file.`);

		return {
			kind: 'base',
			commit: base.commit,
			...(patch && { patch }),
		};
	}

	if (!has_fixture)
		throw new Error(`${name}: has no fixture/ and no "base".`);

	return { kind: 'fixture', dir: fixture };
}

async function load_case(
	root: string,
	name: string,
	defaults: v.InferOutput<typeof defaults_schema>,
) {
	const dir = join(root, name);

	const parsed = v.safeParse(
		case_schema,
		JSON.parse(await readFile(join(dir, 'case.json'), 'utf8')),
	);

	if (!parsed.success)
		throw new Error(
			`${name}/case.json: ${parsed.issues.map((i) => i.message).join('; ')}`,
		);

	const { base, ...rest } = parsed.output;
	const start = await case_start(dir, name, base);

	const names = parsed.output.checks.map((c) => c.name);

	if (new Set(names).size !== names.length)
		throw new Error(`${name}/case.json: check names must differ.`);

	return {
		name,
		dir,
		start,
		...rest,
		setup: [...defaults.setup, ...rest.setup],
	} satisfies EvalCase;
}

/**
 * The cases in a directory: one folder each, holding `case.json` and
 * either a `fixture/` folder or a `base` commit. `defaults.json` in the
 * directory adds setup to every case. `only` keeps the named cases.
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

	const defaults = await load_defaults(root);

	return Promise.all(
		names.map((name) => load_case(root, name, defaults)),
	);
}
