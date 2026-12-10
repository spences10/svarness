import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import {
	git_identity,
	identity_args,
	placeholder_note,
} from './git-identity.ts';

export type Worktree = {
	/** The folder the agent works in. */
	root: string;
	/** The top folder of the checkout it was opened from. */
	repo: string;
	/** `agents/<name>`. */
	branch: string;
	/** What the coordinator should know, such as changes not carried over. */
	notes: string[];
	/** Commits what is left, removes the folder, and keeps or deletes the branch. */
	close(): Promise<WorktreeResult>;
};

export type WorktreeResult = {
	branch: string;
	/** A branch with no commits and no changes is deleted. */
	kept: boolean;
	/** Commits on the branch since it left the parent's HEAD. */
	commits: number;
	/** `git diff --stat` of those commits. */
	diffstat: string;
	/** The commit it started from, which its diff is taken against. */
	base: string;
	/** What else the user should know, such as a placeholder author. */
	note?: string;
};

export type Git = (...args: string[]) => Promise<string>;

export function git_in(cwd: string): Git {
	return (...args) =>
		new Promise((resolve, reject) => {
			execFile(
				'git',
				args,
				{ cwd, maxBuffer: 16_777_216, env: git_env() },
				(error, stdout, stderr) => {
					if (error)
						reject(new Error(stderr.trim() || error.message));
					else resolve(stdout);
				},
			);
		});
}

// Git's own variables would point it at another repository.
const repository_vars = new Set([
	'GIT_DIR',
	'GIT_WORK_TREE',
	'GIT_INDEX_FILE',
	'GIT_COMMON_DIR',
]);

function git_env() {
	return {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				([key]) => !repository_vars.has(key),
			),
		),
		GIT_TERMINAL_PROMPT: '0',
	};
}

const name_pattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export type WorktreeOptions = {
	/** Where worktrees live. Default `$XDG_DATA_HOME/svarness/worktrees`. */
	folder?: string;
};

function default_folder() {
	return join(
		process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'),
		'svarness',
		'worktrees',
	);
}

// The repository's top folder and the commit a worktree starts from.
async function repository_of(here: Git) {
	let top: string;

	try {
		top = (await here('rev-parse', '--show-toplevel')).trim();
	} catch {
		throw new Error(
			'A worktree needs a git repository, and this folder is not in one.',
		);
	}

	try {
		const head = (await here('rev-parse', '--verify', 'HEAD')).trim();

		return { top: await realpath(top), head };
	} catch {
		throw new Error(
			'A worktree needs a commit to start from, and this repository has none.',
		);
	}
}

// Commits what is left in the worktree, removes it, and deletes the
// branch when nothing is on it.
async function close_worktree(
	here: Git,
	worktree: {
		root: string;
		branch: string;
		name: string;
		head: string;
	},
): Promise<WorktreeResult> {
	const { root, branch, name, head } = worktree;
	const inside = git_in(root);
	await inside('add', '-A');

	let note: string | undefined;

	if ((await inside('status', '--porcelain')).trim()) {
		const identity = await git_identity(root);
		note = placeholder_note(identity);

		await inside(
			...identity_args(identity),
			'-c',
			'commit.gpgsign=false',
			'commit',
			'--no-verify',
			'-m',
			`Agent ${name}: changes left in the worktree`,
		);
	}

	const commits = Number(
		(await inside('rev-list', '--count', `${head}..HEAD`)).trim(),
	);

	const diffstat = commits
		? (await inside('diff', '--stat', head, 'HEAD')).trim()
		: '';

	await here('worktree', 'remove', '--force', root);

	if (!commits) await here('branch', '-D', branch);

	return {
		branch,
		kept: commits > 0,
		commits,
		diffstat,
		base: head,
		...(note && { note }),
	};
}

/**
 * Gives an agent its own checkout: `git worktree add` on a new branch
 * `agents/<name>` from the HEAD of the repository `cwd` is in.
 *
 * The folder is `<data>/svarness/worktrees/<repo>-<hash>/<name>`, in the
 * user's data folder: outside the checkout, so git never lists it as
 * untracked and no `.gitignore` changes. It cannot sit inside `.git`:
 * the secrets denylist counts every folder above the workspace, and
 * denies `.git`.
 *
 * Rejects when `cwd` is not in a git repository, the repository has no
 * commit, or the branch already exists (an earlier agent's, kept).
 */
export async function open_worktree(
	cwd: string,
	name: string,
	options: WorktreeOptions = {},
): Promise<Worktree> {
	if (!name_pattern.test(name))
		throw new Error(
			`${JSON.stringify(name)} is not a usable agent name for a worktree: start with a letter or digit, then letters, digits, . _ -.`,
		);
	const here = git_in(cwd);
	const { top, head } = await repository_of(here);
	const branch = `agents/${name}`;

	const exists = await here(
		'rev-parse',
		'--verify',
		'--quiet',
		`refs/heads/${branch}`,
	).then(
		() => true,
		() => false,
	);

	if (exists)
		throw new Error(
			`The branch ${branch} already exists, kept from an earlier agent.`,
		);

	const id = createHash('sha256')
		.update(top)
		.digest('hex')
		.slice(0, 8);

	const folder = join(
		options.folder ?? default_folder(),
		`${basename(top)}-${id}`,
	);

	await mkdir(folder, { recursive: true });
	const path = join(folder, name);
	await here('worktree', 'add', '-b', branch, path, head);
	const root = await realpath(path);
	const notes: string[] = [];

	if ((await here('status', '--porcelain')).trim())
		notes.push(
			`The checkout has uncommitted changes, which are not in ${branch}. It starts from the last commit.`,
		);
	let closing: Promise<WorktreeResult> | undefined;

	return {
		root,
		repo: top,
		branch,
		notes,
		close: () =>
			(closing ??= close_worktree(here, {
				root,
				branch,
				name,
				head,
			})),
	};
}
