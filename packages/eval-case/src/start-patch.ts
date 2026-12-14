import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { cases_folder } from './case-schema.ts';
import { git_output } from './git.ts';

/** A file write a session recorded: the text before it (null: none). */
export type RecordedChange = {
	path: string;
	before: string | null;
	// Too large to keep: the text before is unknown.
	omitted?: boolean;
};

export type StartPatch = {
	// `HEAD` of the workspace's repository now.
	commit: string;
	// A patch `git apply` accepts at the repository's root, from `commit`.
	patch: Buffer;
	files: number;
	// Recorded paths outside the repository, left out of the patch.
	outside: string[];
	// Recorded paths excluded by the project's ignore rules or case folder.
	excluded: number;
	// Paths from the repository's root that were untracked and not
	// ignored, and are copied into the patch in full. Not the files the
	// turn created.
	untracked: string[];
};

const forward = (path: string) => path.split(sep).join('/');

// Where `path` is from the repository's root, or undefined outside it.
function repo_path(
	top: string,
	workspace: { given: string; real: string },
	path: string,
) {
	const abs = path.startsWith(workspace.given + sep)
		? join(workspace.real, path.slice(workspace.given.length))
		: resolve(workspace.real, path);

	const rel = relative(top, abs);

	return rel.startsWith('..') || isAbsolute(rel)
		? undefined
		: forward(rel);
}

// Puts what the file said at the start into the index file `env` names.
async function set_start_text(
	top: string,
	rel: string,
	before: string | null,
	env: Record<string, string>,
) {
	const literal = ['--literal-pathspecs'];

	if (before === null) {
		await git_output(
			top,
			[...literal, 'update-index', '--force-remove', '--', rel],
			{ env },
		);

		return;
	}

	const listed = await git_output(
		top,
		[...literal, 'ls-files', '-s', '-z', '--', rel],
		{ env },
	);

	const mode = /^(100755) /.exec(listed.toString())?.[1] ?? '100644';

	const sha = (
		await git_output(top, ['hash-object', '-w', '--stdin'], {
			env,
			input: before,
		})
	)
		.toString()
		.trim();

	await git_output(
		top,
		[
			...literal,
			'update-index',
			'--add',
			'--replace',
			'--cacheinfo',
			`${mode},${sha},${rel}`,
		],
		{ env },
	);
}

// update-index --cacheinfo bypasses Git's ignore rules and the case
// exclusion on git add. Filter before writing any recorded blobs. Ask
// Git with the real index so tracked files matching an ignore rule stay.
async function exclude_paths(
	top: string,
	cases: string,
	starts: Map<string, string | null>,
) {
	const count = starts.size;

	for (const path of starts.keys())
		if (path === cases || path.startsWith(`${cases}/`))
			starts.delete(path);

	if (starts.size) {
		// `./` makes a leading colon literal, not pathspec magic.
		const ignored = await git_output(
			top,
			['check-ignore', '-z', '--stdin'],
			{
				input: [...starts.keys()]
					.map((path) => `./${path}\0`)
					.join(''),
				allow_no_match: true,
			},
		);

		for (const path of ignored.toString().split('\0'))
			if (path) starts.delete(path.slice(2));
	}

	return count - starts.size;
}

// `git add -A` treats even a negative pathspec under an ignored
// .svarness as an explicit request to add it. Update tracked paths
// separately and let ls-files select only non-ignored additions.
async function stage_workspace(
	top: string,
	kept: string,
	env: Record<string, string>,
) {
	const paths = ['--', ':/', `:(exclude,top,literal)${kept}`];

	const list = [
		'ls-files',
		'-o',
		'--exclude-standard',
		'-z',
		...paths,
	];

	await git_output(top, ['add', '-u', ...paths], { env });
	const additions = await git_output(top, list, { env });

	if (!additions.length) return additions;
	await git_output(
		top,
		[
			'--literal-pathspecs',
			'add',
			'--pathspec-from-file=-',
			'--pathspec-file-nul',
		],
		{ env, input: additions },
	);

	// Files staged by the user are new to HEAD, but not untracked.
	return git_output(top, list);
}

/**
 * Reconstruct the start of a turn as a patch from the current `HEAD`:
 * the working tree (tracked changes and non-ignored untracked files)
 * with each included path put back to the text it had before its
 * first recorded change. `changes` are the
 * writes of that turn and every later one, oldest first.
 *
 * It builds the tree in a temporary index file and writes blobs to the
 * object database; the working tree and the repository's own index
 * are not touched. The case folders of the project are left out, so a
 * second saved case does not carry the first.
 *
 * Unrecorded writes (e.g. `run_command`) may remain in the result.
 */
export async function start_patch(
	workspace: string,
	changes: readonly RecordedChange[],
): Promise<StartPatch> {
	const given = workspace;
	const real = await realpath(workspace);

	const top = await git_output(real, ['rev-parse', '--show-toplevel'])
		.then((out) => realpath(out.toString().trim()))
		.catch(() => {
			throw new Error('This workspace is not in a git repository.');
		});

	const commit = await git_output(top, [
		'rev-parse',
		'--verify',
		'-q',
		'HEAD^{commit}',
	])
		.then((out) => out.toString().trim())
		.catch(() => {
			throw new Error('The repository has no commits yet.');
		});

	const starts = new Map<string, string | null>();
	const outside: string[] = [];

	for (const change of changes) {
		if (change.omitted)
			throw new Error(
				`${change.path} was changed, but its text was too large to keep (over 256 KiB), so its starting text is unknown.`,
			);
		const rel = repo_path(top, { given, real }, change.path);

		if (rel === undefined) outside.push(change.path);
		else if (!starts.has(rel)) starts.set(rel, change.before);
	}

	const kept = forward(relative(top, cases_folder(real)));
	const excluded = await exclude_paths(top, kept, starts);
	const dir = await mkdtemp(join(tmpdir(), 'svarness-start-'));
	const env = { GIT_INDEX_FILE: join(dir, 'index') };

	try {
		await git_output(top, ['read-tree', commit], { env });
		const others = await stage_workspace(top, kept, env);

		for (const [rel, before] of starts)
			await set_start_text(top, rel, before, env);

		const patch = await git_output(
			top,
			[
				'diff',
				'--cached',
				'--binary',
				'--no-renames',
				'--no-ext-diff',
				'--src-prefix=a/',
				'--dst-prefix=b/',
				commit,
			],
			{ env },
		);

		return {
			commit,
			patch,
			files: (patch.toString('latin1').match(/^diff --git /gm) ?? [])
				.length,
			outside,
			excluded,
			untracked: others
				.toString()
				.split('\0')
				.filter((path) => path && starts.get(path) !== null),
		};
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
