import {
	commit_index,
	repository_top,
	run_git,
	sandbox_git,
	type GitHelpers,
} from './git.ts';
import type { HandIn } from './hand-in.ts';
import { read_sandbox_file, shell_step } from './transfer.ts';
import type { Sandbox } from './types.ts';
import { user_folder } from './user-context.ts';

export const max_patch_bytes = 64 * 1024 * 1024;

export type HandBackInput = {
	helpers: GitHelpers;
	repo: string;
	sandbox: Sandbox;
	hand_in: Pick<HandIn, 'base' | 'baseline'>;
	name: string;
	signal?: AbortSignal;
};

export type HandBack = {
	branch: string;
	commit: string;
	changed: boolean;
};

async function download_patch(
	sandbox: Sandbox,
	baseline: string,
	signal?: AbortSignal,
) {
	const file = '.git/svarness-hand-back.patch';

	await shell_step(
		sandbox,
		[
			`${sandbox_git} add -A`,
			`${sandbox_git} -c diff.noprefix=false diff --cached --binary --full-index --no-renames --no-color --no-ext-diff ${baseline} > ${file}`,
		].join(' && '),
		signal,
		'make the diff',
	);

	return read_sandbox_file(
		sandbox,
		`${sandbox.root}/${file}`,
		max_patch_bytes,
		signal,
	);
}

async function commit_patch(
	top: string,
	patch: Uint8Array,
	{ helpers, hand_in, name, signal }: HandBackInput,
) {
	const identity = await helpers.git_identity(top);

	return commit_index(
		top,
		hand_in.base,
		`Changes from agent ${name}`,
		identity.args,
		async (env) => {
			await run_git(top, ['apply', '--cached', '--binary', '-'], {
				env,
				input: patch,
				signal,
			});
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
		},
		signal,
	);
}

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
		? await commit_patch(top, patch, input)
		: hand_in.base;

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
			delete_error?: string;
	  })
	| {
			ok: false;
			error: string;
	  };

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
