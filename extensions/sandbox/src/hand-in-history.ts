import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quote } from './files.ts';
import { ref_commit, run_git } from './git.ts';
import { shell_step, write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

export const max_bundle_bytes = 32 * 1024 * 1024;
export const max_shell_bundle_bytes = 4 * 1024 * 1024;

const bundle_slack = 4;

async function stored_bytes(top: string) {
	const lines = await run_git(top, ['count-objects', '-v']);

	return lines
		.split('\n')
		.filter((line) => /^(size|size-pack): /.test(line))
		.reduce(
			(sum, line) => sum + Number(line.split(': ')[1]) * 1024,
			0,
		);
}

export type RepoHistory =
	| {
			sent: true;
			bundle: Uint8Array;
			head: string;
			branch?: string;
			default?: { name: string; ref: string };
			commits: number;
			caveats: string[];
	  }
	| { sent: false; reason: string };

const bundle_path = (sandbox: Pick<Sandbox, 'root'>) =>
	`${sandbox.root}/.git/svarness-history.bundle`;

async function default_branch(top: string) {
	const origin = await run_git(top, [
		'symbolic-ref',
		'-q',
		'--short',
		'refs/remotes/origin/HEAD',
	]).then(
		(name) => name.trim().replace(/^origin\//, ''),
		() => undefined,
	);

	for (const name of [origin, 'main', 'master']) {
		if (!name) continue;

		for (const ref of [
			`refs/heads/${name}`,
			`refs/remotes/origin/${name}`,
		])
			if (await ref_commit(top, ref)) return { name, ref };
	}

	return undefined;
}

const bundle_failure = (message: string) =>
	message.split('\n')[0]?.trim() ?? '';

async function make_bundle(
	top: string,
	revs: readonly string[],
	limit: number,
	signal?: AbortSignal,
): Promise<{ bundle: Uint8Array } | { reason: string }> {
	const folder = await mkdtemp(join(tmpdir(), 'svarness-history-'));

	try {
		const file = join(folder, 'history.bundle');

		await run_git(top, ['bundle', 'create', '-q', file, ...revs], {
			signal,
		});
		const { size } = await stat(file);

		if (size > limit)
			return {
				reason: `its history is ${(size / 1024 / 1024).toFixed(1)} MB as a bundle, over the ${limit / 1024 / 1024} MB limit`,
			};

		return { bundle: new Uint8Array(await readFile(file)) };
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

export async function plan_history(input: {
	top: string;
	head: string;
	upload: boolean;
	signal?: AbortSignal;
}): Promise<RepoHistory> {
	const { top, head, signal } = input;

	try {
		if (
			(
				await run_git(top, ['rev-parse', '--is-shallow-repository'])
			).trim() === 'true'
		)
			return {
				sent: false,
				reason:
					'this repository is a shallow clone, so its history is incomplete',
			};

		const limit = input.upload
			? max_bundle_bytes
			: max_shell_bundle_bytes;

		const stored = await stored_bytes(top);

		if (stored > limit * bundle_slack)
			return {
				sent: false,
				reason: `the repository's objects take ${(stored / 1024 / 1024).toFixed(0)} MB, far over the ${limit / 1024 / 1024} MB limit for a bundle`,
			};

		const branch = await run_git(top, [
			'symbolic-ref',
			'-q',
			'--short',
			'HEAD',
		]).then(
			(name) => name.trim(),
			() => undefined,
		);

		const found = await default_branch(top);
		const other = found && found.name !== branch ? found : undefined;
		const revs = ['HEAD', ...(other ? [other.ref] : [])];

		const made = await make_bundle(top, revs, limit, signal);

		if ('reason' in made) return { sent: false, reason: made.reason };

		return {
			sent: true,
			bundle: made.bundle,
			head,
			branch,
			default: other,
			commits: Number(
				(await run_git(top, ['rev-list', '--count', ...revs])).trim(),
			),
			caveats: await caveats(top, head),
		};
	} catch (error) {
		if (signal?.aborted) throw error;

		return {
			sent: false,
			reason: `git could not bundle it (${bundle_failure(error instanceof Error ? error.message : String(error))})`,
		};
	}
}

async function caveats(top: string, head: string) {
	const found: string[] = [];

	const tracked = await run_git(top, ['ls-tree', '-r', head]).catch(
		() => '',
	);

	if (tracked.split('\n').some((line) => line.startsWith('160000 ')))
		found.push(
			'The repository has submodules: their commits and files are not in the sandbox, only the recorded commit of each.',
		);

	const attributes = await run_git(top, [
		'grep',
		'-l',
		'filter=lfs',
		head,
		'--',
		'.gitattributes',
		'**/.gitattributes',
	]).catch(() => '');

	if (attributes.trim())
		found.push(
			'The repository uses Git LFS: the history holds LFS pointers, not file contents, and the sandbox has no LFS.',
		);

	return found;
}

export async function send_history(
	sandbox: Sandbox,
	history: Extract<RepoHistory, { sent: true }>,
	signal?: AbortSignal,
) {
	const file = bundle_path(sandbox);

	await write_sandbox_file(sandbox, file, history.bundle, signal);

	const { branch, default: other } = history;

	const commands = [
		`git symbolic-ref HEAD ${quote(`refs/heads/${branch ?? 'svarness'}`)}`,
		`git fetch -q ${quote(file)} '+HEAD:refs/svarness/history'${other ? ` ${quote(`+${other.ref}:refs/svarness/default`)}` : ''}`,
		...(other
			? [
					`git update-ref ${quote(`refs/heads/${other.name}`)} refs/svarness/default`,
				]
			: []),
		branch
			? `git update-ref ${quote(`refs/heads/${branch}`)} refs/svarness/history && git reset -q --hard`
			: 'git checkout -q --detach refs/svarness/history',
		'git update-ref -d refs/svarness/history',
		...(other ? ['git update-ref -d refs/svarness/default'] : []),
		`rm -f ${quote(file)}`,
	];

	await shell_step(
		sandbox,
		commands.join(' && '),
		signal,
		"take the repository's history",
	);
}

export async function remove_paths(
	sandbox: Sandbox,
	paths: readonly string[],
	signal?: AbortSignal,
) {
	if (!paths.length) return;

	const list = `${sandbox.root}/.git/svarness-deleted.list`;

	await write_sandbox_file(
		sandbox,
		list,
		new TextEncoder().encode(paths.join('\0')),
		signal,
	);

	await shell_step(
		sandbox,
		`xargs -0 rm -rf -- < ${quote(list)} && rm -f ${quote(list)}`,
		signal,
		'remove the files you deleted',
	);
}

export async function changed_paths(
	top: string,
	head: string,
	base: string,
) {
	const listed = (
		await run_git(top, [
			'diff-tree',
			'-r',
			'-z',
			'--name-status',
			'--no-renames',
			head,
			base,
		])
	).split('\0');

	const present = new Set<string>();
	const cleared = new Set<string>();

	for (let i = 0; i + 1 < listed.length; i += 2) {
		const [status, path] = [listed[i], listed[i + 1]];

		if (!status || !path) continue;
		cleared.add(path);

		if (status !== 'D') present.add(path);
	}

	return { present, cleared: [...cleared] };
}

const no_remote =
	'There is no remote: you cannot push or fetch. Your changes come back to the user as one commit on a branch.';

export function history_note(history: RepoHistory) {
	if (!history.sent)
		return `The repository's git history was not sent: ${history.reason}. The sandbox's git log shows one commit, "svarness baseline", holding the files as they are now, so git blame and git diff against another branch do not work. ${no_remote}`;

	const where = history.branch
		? `branch ${history.branch}`
		: 'a detached HEAD';

	return [
		`The sandbox has the repository's git history: ${history.commits} commit${history.commits === 1 ? '' : 's'}${history.default ? ' (all that were sent, commits only on the default branch included)' : ''}, up to commit ${history.head.slice(0, 12)} on ${where}${history.default ? `, and the default branch ${history.default.name}, so git diff ${history.default.name}...HEAD works` : ''}. The user's uncommitted changes, if any, are one commit "svarness baseline" on top.`,
		no_remote,
		'Stay on the branch you start on: what comes back is the final state of the files compared with the "svarness baseline" commit, not the commits or branches you make.',
		...history.caveats,
	].join(' ');
}
