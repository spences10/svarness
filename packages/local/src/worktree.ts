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
	root: string;
	repo: string;
	branch: string;
	notes: string[];
	close(): Promise<WorktreeResult>;
};

export type WorktreeResult = {
	branch: string;
	kept: boolean;
	commits: number;
	diffstat: string;
	base: string;
	note?: string;
};

export type Git = (...args: string[]) => Promise<string>;

export function git_in(cwd: string, signal?: AbortSignal): Git {
	return (...args) =>
		new Promise((resolve, reject) => {
			execFile(
				'git',
				args,
				{ cwd, signal, maxBuffer: 16_777_216, env: git_env() },
				(error, stdout, stderr) => {
					if (error)
						reject(new Error(stderr.trim() || error.message));
					else resolve(stdout);
				},
			);
		});
}

const repository_vars = new Set([
	'GIT_DIR',
	'GIT_WORK_TREE',
	'GIT_INDEX_FILE',
	'GIT_COMMON_DIR',
]);

export function git_env() {
	return {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				([key]) => !repository_vars.has(key),
			),
		),
		GIT_TERMINAL_PROMPT: '0',
	};
}

export function ref_exists(here: Git, ref: string) {
	return here('rev-parse', '--verify', '--quiet', ref).then(
		() => true,
		() => false,
	);
}

const agent_prefix = 'agents/';
const name_pattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function is_agent_branch(branch: string) {
	return (
		branch.startsWith(agent_prefix) &&
		name_pattern.test(branch.slice(agent_prefix.length))
	);
}

export type WorktreeOptions = {
	folder?: string;
};

function default_folder() {
	return join(
		process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'),
		'svarness',
		'worktrees',
	);
}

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

export async function open_worktree(
	cwd: string,
	name: string,
	options: WorktreeOptions = {},
): Promise<Worktree> {
	const branch = agent_prefix + name;

	if (!is_agent_branch(branch))
		throw new Error(
			`${JSON.stringify(name)} is not a usable agent name for a worktree: start with a letter or digit, then letters, digits, . _ -.`,
		);
	const here = git_in(cwd);
	const { top, head } = await repository_of(here);

	if (await ref_exists(here, `refs/heads/${branch}`))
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
