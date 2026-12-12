import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import {
	relative_inside,
	to_posix,
} from '@svarness/workspace-host/paths';
import { git_output } from '@svarness/workspace-host/git';
import { cases_folder } from './case-schema.ts';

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
	// Paths from the repository's root that were untracked and not
	// ignored, and are copied into the patch in full. Not the files the
	// turn created.
	untracked: string[];
};

// A recorded absolute path may name the workspace through a symlink.
function repo_path(
	top: string,
	workspace: string,
	real: string,
	path: string,
) {
	const local = isAbsolute(path)
		? relative_inside(workspace, path)
		: path;

	const rel = relative_inside(top, resolve(real, local ?? path));

	return rel && to_posix(rel);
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

/**
 * What differed from `HEAD` when the turn that made `changes` began,
 * as a patch from `HEAD`: the working tree (tracked changes, and
 * untracked files that are not ignored) with each recorded path put
 * back to the text it had before its first change. `changes` are the
 * writes of that turn and every later one, oldest first.
 *
 * It builds the tree in a temporary index file and writes blobs to the
 * object database; the working tree and the repository's own index
 * are not touched. The case folders of the project are left out, so a
 * second saved case does not carry the first.
 *
 * Writes by `run_command` are not recorded, so they stay in the patch.
 */
export async function start_patch(
	workspace: string,
	changes: readonly RecordedChange[],
): Promise<StartPatch> {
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
		const rel = repo_path(top, workspace, real, change.path);

		if (!rel) outside.push(change.path);
		else if (!starts.has(rel)) starts.set(rel, change.before);
	}

	const kept = relative_inside(top, cases_folder(real));

	const skip = kept
		? [`:(exclude,top,literal)${to_posix(kept)}`]
		: [];

	const dir = await mkdtemp(join(tmpdir(), 'svarness-start-'));
	const env = { GIT_INDEX_FILE: join(dir, 'index') };

	try {
		const others = await git_output(top, [
			'ls-files',
			'-o',
			'--exclude-standard',
			'-z',
			'--',
			':/',
			...skip,
		]);

		await git_output(top, ['read-tree', commit], { env });

		await git_output(top, ['add', '-A', '--', ':/', ...skip], {
			env,
		});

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
			untracked: others
				.toString()
				.split('\0')
				.filter((path) => path && starts.get(path) !== null),
		};
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
