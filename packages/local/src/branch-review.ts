import { execFile } from 'node:child_process';
import {
	git_identity,
	identity_args,
	placeholder_note,
} from './git-identity.ts';
import { git_in, type Git } from './worktree.ts';

export type ReviewedBranch = {
	branch: string;
	base?: string;
};

export type BranchDone =
	| { ok: true; text: string }
	| { ok: false; reason: string };

const agent_branch = /^agents\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

async function exists(here: Git, ref: string) {
	return here('rev-parse', '--verify', '--quiet', ref).then(
		() => true,
		() => false,
	);
}

async function refusal(here: Git, { branch }: ReviewedBranch) {
	if (!agent_branch.test(branch))
		return `${branch} is not a branch an agent made.`;

	if (!(await exists(here, `refs/heads/${branch}`)))
		return `The branch ${branch} is gone.`;

	return undefined;
}

async function base_of(here: Git, { branch, base }: ReviewedBranch) {
	if (base && (await exists(here, `${base}^{commit}`))) return base;

	return (await here('merge-base', 'HEAD', branch)).trim();
}

const some_paths = (paths: string[]) =>
	paths.length > 4
		? `${paths.slice(0, 4).join(', ')} and ${paths.length - 4} more`
		: paths.join(', ');

const split_z = (text: string) => text.split('\0').filter(Boolean);

async function merge_refusal(here: Git, reviewed: ReviewedBranch) {
	if (await exists(here, 'MERGE_HEAD'))
		return 'The checkout is in the middle of a merge. Finish or abort it first.';

	const staged = split_z(
		await here('diff', '--cached', '--name-only', '-z'),
	);

	if (staged.length)
		return `The checkout has staged changes (${some_paths(staged)}). Commit or unstage them first.`;

	const touched = new Set(
		split_z(
			await here(
				'diff',
				'--name-only',
				'-z',
				'--no-renames',
				await base_of(here, reviewed),
				reviewed.branch,
			),
		),
	);

	const dirty = split_z(
		await here(
			'status',
			'--porcelain',
			'-z',
			'--no-renames',
			'--untracked-files=all',
		),
	)
		.map((entry) => entry.slice(3))
		.filter((path) => touched.has(path));

	if (dirty.length)
		return `The checkout has uncommitted changes to files the branch changes (${some_paths(dirty)}). Commit or stash them first.`;

	return undefined;
}

export async function merge_branch(
	cwd: string,
	reviewed: ReviewedBranch,
): Promise<BranchDone> {
	const here = git_in(cwd);
	const { branch } = reviewed;

	try {
		const reason =
			(await refusal(here, reviewed)) ??
			(await merge_refusal(here, reviewed));

		if (reason) return { ok: false, reason };

		const identity = await git_identity(cwd);

		try {
			await here(
				...identity_args(identity),
				'-c',
				'commit.gpgsign=false',
				'merge',
				'--no-edit',
				branch,
			);
		} catch (error) {
			const conflicts = split_z(
				await here(
					'diff',
					'--name-only',
					'-z',
					'--diff-filter=U',
				).catch(() => ''),
			);

			await here('merge', '--abort').catch(() => {});

			return {
				ok: false,
				reason: conflicts.length
					? `The merge conflicts in ${some_paths(conflicts)}. The checkout is as it was, and ${branch} is unchanged.`
					: `git could not merge ${branch}: ${error instanceof Error ? error.message : String(error)}`,
			};
		}

		const head = (await here('rev-parse', '--short', 'HEAD')).trim();

		const into = (
			await here('branch', '--show-current').catch(() => '')
		).trim();

		return {
			ok: true,
			text: [
				`Merged ${branch} into ${into || 'the checkout'} at ${head}.`,
				placeholder_note(identity),
			]
				.filter(Boolean)
				.join(' '),
		};
	} catch (error) {
		return {
			ok: false,
			reason: error instanceof Error ? error.message : String(error),
		};
	}
}

const gh = (cwd: string, ...args: string[]) =>
	new Promise<string>((resolve, reject) => {
		execFile(
			'gh',
			args,
			{ cwd, env: { ...process.env, GH_PROMPT_DISABLED: '1' } },
			(error, stdout, stderr) => {
				if (error) reject(new Error(stderr.trim() || error.message));
				else resolve(stdout.trim());
			},
		);
	});

export async function publish_branch(
	cwd: string,
	reviewed: ReviewedBranch,
): Promise<BranchDone> {
	const here = git_in(cwd);
	const { branch } = reviewed;

	try {
		const reason = await refusal(here, reviewed);

		if (reason) return { ok: false, reason };
		const into = (await here('branch', '--show-current')).trim();

		const remote = (
			await here('config', `branch.${into}.remote`).catch(() => '')
		).trim();

		if (!remote)
			return {
				ok: false,
				reason: 'The current branch follows no remote.',
			};
		await gh(cwd, 'repo', 'view', '--json', 'url');
		await here('push', remote, `refs/heads/${branch}`);

		const url = await gh(
			cwd,
			'pr',
			'create',
			'--fill',
			'--head',
			branch,
			'--base',
			into,
		);

		return { ok: true, text: url };
	} catch (error) {
		return {
			ok: false,
			reason: error instanceof Error ? error.message : String(error),
		};
	}
}

export function create_branch_lander(cwd: string) {
	return {
		publish: (reviewed: ReviewedBranch) =>
			publish_branch(cwd, reviewed),
		merge: (reviewed: ReviewedBranch) => merge_branch(cwd, reviewed),
	};
}
