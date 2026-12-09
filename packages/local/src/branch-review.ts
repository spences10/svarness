import { git_in, type Git } from './worktree.ts';

/** What a review needs of a branch an agent left. */
export type ReviewedBranch = {
	/** `agents/<name>`. */
	branch: string;
	/** The commit it started from; absent: the merge base with the checkout. */
	base?: string;
};

/** The result of merging or discarding: what happened, or why not. */
export type BranchDone =
	| { ok: true; text: string }
	| { ok: false; reason: string };

/** Characters of a diff kept; the rest is cut with a note. */
export const max_diff_chars = 400_000;

// Only a branch of an agent is ever merged or deleted here.
const agent_branch = /^agents\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

async function exists(here: Git, ref: string) {
	return here('rev-parse', '--verify', '--quiet', ref).then(
		() => true,
		() => false,
	);
}

// Why the branch cannot be reviewed, if it cannot.
async function refusal(here: Git, { branch }: ReviewedBranch) {
	if (!agent_branch.test(branch))
		return `${branch} is not a branch an agent made.`;

	if (!(await exists(here, `refs/heads/${branch}`)))
		return `The branch ${branch} is gone.`;

	return undefined;
}

// The commit the branch's own work starts from.
async function base_of(here: Git, { branch, base }: ReviewedBranch) {
	if (base && (await exists(here, `${base}^{commit}`))) return base;

	return (await here('merge-base', 'HEAD', branch)).trim();
}

const some_paths = (paths: string[]) =>
	paths.length > 4
		? `${paths.slice(0, 4).join(', ')} and ${paths.length - 4} more`
		: paths.join(', ');

const split_z = (text: string) => text.split('\0').filter(Boolean);

/**
 * The branch's changes as `git diff` writes them, against the commit it
 * started from, so what the user sees is what the agent did and not what
 * the checkout has done since.
 */
export async function branch_diff(
	cwd: string,
	reviewed: ReviewedBranch,
): Promise<string> {
	const here = git_in(cwd);
	const refused = await refusal(here, reviewed);

	if (refused) throw new Error(refused);

	const text = await here(
		'diff',
		'--no-color',
		'--no-ext-diff',
		'--no-renames',
		await base_of(here, reviewed),
		reviewed.branch,
	);

	return text.length > max_diff_chars
		? `${text.slice(0, max_diff_chars)}\n\\ The diff is cut here; git diff shows the rest.\n`
		: text;
}

// Why a merge must not start, if it must not.
async function merge_refusal(here: Git, reviewed: ReviewedBranch) {
	if (await exists(here, 'MERGE_HEAD'))
		return 'The checkout is in the middle of a merge. Finish or abort it first.';

	const staged = split_z(
		await here('diff', '--cached', '--name-only', '-z'),
	);

	// A merge commit would take staged changes in with the branch.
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

/**
 * Merges the branch into the checkout's current branch. Refuses, and
 * leaves the checkout and the branch as they are, when the checkout is
 * mid-merge, has staged changes, has uncommitted or untracked changes to
 * a file the branch changes, or when the merge conflicts (it is aborted).
 * Git decides whether to fast-forward or to make a merge commit.
 */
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

		const configured = await here('config', 'user.email').then(
			(email) => !!email.trim(),
			() => false,
		);

		try {
			await here(
				...(configured
					? []
					: [
							'-c',
							'user.name=svarness',
							'-c',
							'user.email=svarness@localhost',
						]),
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
			text: `Merged ${branch} into ${into || 'the checkout'} at ${head}.`,
		};
	} catch (error) {
		return {
			ok: false,
			reason: error instanceof Error ? error.message : String(error),
		};
	}
}

/** Deletes the branch, and says which commit it was at so it can be restored. */
export async function discard_branch(
	cwd: string,
	reviewed: ReviewedBranch,
): Promise<BranchDone> {
	const here = git_in(cwd);
	const { branch } = reviewed;

	try {
		const reason = await refusal(here, reviewed);

		if (reason) return { ok: false, reason };
		const tip = (await here('rev-parse', '--short', branch)).trim();

		await here('branch', '-D', branch);

		return {
			ok: true,
			text: `Deleted ${branch}, which was at ${tip}; git branch ${branch} ${tip} brings it back.`,
		};
	} catch (error) {
		return {
			ok: false,
			reason: error instanceof Error ? error.message : String(error),
		};
	}
}

/** The three things a review does with a branch, for the checkout at `cwd`. */
export function create_branch_reviewer(cwd: string) {
	return {
		diff: (reviewed: ReviewedBranch) => branch_diff(cwd, reviewed),
		merge: (reviewed: ReviewedBranch) => merge_branch(cwd, reviewed),
		discard: (reviewed: ReviewedBranch) =>
			discard_branch(cwd, reviewed),
	};
}
