// Hand-back: the agent's changes, `git diff` against the sandbox's
// baseline, come back as a commit on a new local branch `agents/<name>`
// on top of the hand-in's base. The user's checkout and index are never
// touched: the patch is applied to a temporary index and the branch is
// written with plumbing. Files the repository's .gitignore ignores do
// not come back, nor does the user's folder (`user_folder`) of files
// copied in (user-context.ts), whatever the sandbox's own git says.
import { git_identity, identity_args } from '@svarness/local';
import { user_folder } from '@svarness/model';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run_git, repository_top, sandbox_git } from './git.ts';
import type { HandIn } from './hand-in.ts';
import { read_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

/** The largest patch hand-back accepts. */
export const max_patch_bytes = 64 * 1024 * 1024;

export type HandBackInput = {
	/** A folder in the repository the hand-in came from. */
	repo: string;
	sandbox: Sandbox;
	hand_in: Pick<HandIn, 'base' | 'baseline'>;
	/** The agent's name: the branch is `agents/<name>`. */
	name: string;
	signal?: AbortSignal;
};

export type HandBack = {
	branch: string;
	commit: string;
	/** False when the agent changed nothing: the branch is the base. */
	changed: boolean;
};

// The agent's changes as a binary patch, made and downloaded.
async function download_patch(
	sandbox: Sandbox,
	baseline: string,
	signal?: AbortSignal,
) {
	const file = '.git/svarness-hand-back.patch';

	const result = await sandbox.shell(
		[
			`${sandbox_git} add -A`,
			`${sandbox_git} -c diff.noprefix=false diff --cached --binary --full-index --no-renames --no-color --no-ext-diff ${baseline} > ${file}`,
		].join(' && '),
		{ signal },
	);

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not make the diff (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return read_sandbox_file(
		sandbox,
		`${sandbox.root}/${file}`,
		max_patch_bytes,
		signal,
	);
}

// The base with the patch applied, as a new commit.
async function commit_patch(
	top: string,
	base: string,
	patch: Uint8Array,
	name: string,
	signal?: AbortSignal,
) {
	const folder = await mkdtemp(join(tmpdir(), 'svarness-hand-back-'));
	const env = { GIT_INDEX_FILE: join(folder, 'index') };

	try {
		await run_git(top, ['read-tree', base], { env, signal });
		await run_git(top, ['apply', '--cached', '--binary', '-'], {
			env,
			input: patch,
			signal,
		});
		// The user's files copied in are not the agent's work: dropped here,
		// where nothing in the sandbox can keep them.
		await run_git(
			top,
			[
				'rm',
				'-r',
				'-q',
				'--cached',
				'--ignore-unmatch',
				'--',
				user_folder,
			],
			{ env, signal },
		);
		const tree = (await run_git(top, ['write-tree'], { env })).trim();

		const base_tree = (
			await run_git(top, ['rev-parse', `${base}^{tree}`])
		).trim();

		if (tree === base_tree) return base;

		return (
			await run_git(
				top,
				[
					...identity_args(await git_identity(top)),
					'commit-tree',
					tree,
					'-p',
					base,
					'-m',
					`Changes from agent ${name}`,
				],
				{ signal },
			)
		).trim();
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

/** Brings the agent's changes back as branch `agents/<name>`. */
export async function hand_back(
	input: HandBackInput,
): Promise<HandBack> {
	const { sandbox, hand_in, name, signal } = input;
	const top = await repository_top(input.repo);
	const branch = `agents/${name}`;

	await run_git(top, ['check-ref-format', '--branch', branch]);

	const patch = await download_patch(
		sandbox,
		hand_in.baseline,
		signal,
	);

	const commit = patch.length
		? await commit_patch(top, hand_in.base, patch, name, signal)
		: hand_in.base;

	// The empty old value refuses to move a branch that already exists.
	await run_git(top, [
		'update-ref',
		`refs/heads/${branch}`,
		commit,
		'',
	]);

	return { branch, commit, changed: commit !== hand_in.base };
}

export type Returned =
	| (HandBack & {
			ok: true;
			/** The sandbox could not be deleted; the branch is there. */
			delete_error?: string;
	  })
	| {
			ok: false;
			/** Why the changes did not reach a branch. The sandbox is kept. */
			error: string;
	  };

/**
 * Hand-back, then the sandbox is deleted, only once the branch exists.
 * If hand-back fails the sandbox stays, so nothing the agent did is lost.
 */
export async function return_changes(
	input: HandBackInput,
): Promise<Returned> {
	let returned: HandBack;

	try {
		returned = await hand_back(input);
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}

	try {
		await input.sandbox.destroy();

		return { ok: true, ...returned };
	} catch (error) {
		return {
			ok: true,
			...returned,
			delete_error:
				error instanceof Error ? error.message : String(error),
		};
	}
}
