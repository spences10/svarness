import { createHash } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import type { WorkspaceResult } from 'svarness';
import {
	git_in,
	ref_exists,
	type Git,
	type GitHelpers,
} from './git.ts';

export const worktree_commit_subject = (name: string) =>
	`Agent ${name}: changes left in the worktree`;

const agent_prefix = 'agents/';
const name_pattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function is_agent_branch(branch: string) {
	return (
		branch.startsWith(agent_prefix) &&
		name_pattern.test(branch.slice(agent_prefix.length))
	);
}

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
	helpers: GitHelpers,
	worktree: {
		root: string;
		branch: string;
		name: string;
		head: string;
	},
): Promise<WorkspaceResult> {
	const { root, branch, name, head } = worktree;
	const inside = git_in(root, helpers);
	await inside('add', '-A');

	let note: string | undefined;

	if ((await inside('status', '--porcelain')).trim()) {
		const identity = await helpers.git_identity(root);
		note = identity.note;

		await inside(
			...identity.args,
			'-c',
			'commit.gpgsign=false',
			'commit',
			'--no-verify',
			'-m',
			worktree_commit_subject(name),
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
	helpers: GitHelpers,
) {
	const branch = agent_prefix + name;

	if (!is_agent_branch(branch))
		throw new Error(
			`${JSON.stringify(name)} is not a usable agent name for a worktree: start with a letter or digit, then letters, digits, . _ -.`,
		);
	const here = git_in(cwd, helpers);
	const { top, head } = await repository_of(here);

	if (await ref_exists(here, `refs/heads/${branch}`))
		throw new Error(
			`The branch ${branch} already exists, kept from an earlier agent.`,
		);

	const id = createHash('sha256')
		.update(top)
		.digest('hex')
		.slice(0, 8);

	const folder = join(default_folder(), `${basename(top)}-${id}`);

	await mkdir(folder, { recursive: true });
	const path = join(folder, name);
	await here('worktree', 'add', '-b', branch, path, head);
	const root = await realpath(path);
	const notes: string[] = [];

	if ((await here('status', '--porcelain')).trim())
		notes.push(
			`The checkout has uncommitted changes, which are not in ${branch}. It starts from the last commit.`,
		);
	let closing: Promise<WorkspaceResult> | undefined;

	return {
		root,
		repo: top,
		branch,
		notes,
		close: () =>
			(closing ??= close_worktree(here, helpers, {
				root,
				branch,
				name,
				head,
			})),
	};
}
