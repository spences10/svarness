// The repository's git history for the sandbox, sent as a `git bundle`
// of HEAD and the default branch over the file channel. No credential
// is involved and there is no remote in the sandbox.
//
// A bundle ships every commit unfiltered, and the secrets denylist
// (packages/local/src/guardrails.ts) is path-based. So before bundling,
// every path that ever existed in the history to be sent is checked
// (paths only, never contents). If one matches, or the history is
// shallow, too large or cannot be bundled, no history is sent: the
// caller falls back to a synthetic baseline and the note says why.
import type { Guardrails } from '@svarness/local';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quote } from './files.ts';
import { run_git } from './git.ts';
import { write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

/**
 * The largest bundle sent. This repository's 770 commits are 8.8 MB and
 * went up in 7 to 20 s, so 32 MiB is about three and a half times that,
 * about a minute at the slowest measured rate. Without the provider's
 * upload a file moves 48 KB a command, so the cap is 4 MiB.
 */
export const max_bundle_bytes = 32 * 1024 * 1024;
export const max_shell_bundle_bytes = 4 * 1024 * 1024;

// A repository this many times over the cap is not bundled to find out.
const bundle_slack = 4;

// Bytes of every pack and loose object, from `git count-objects -v`.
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
			/** The checked-out branch; absent when HEAD is detached. */
			branch?: string;
			/** The default branch and the ref on this machine it comes from. */
			default?: { name: string; ref: string };
			commits: number;
			/** What in the history the sandbox does not fully have. */
			caveats: string[];
	  }
	| { sent: false; reason: string };

const bundle_path = (sandbox: Pick<Sandbox, 'root'>) =>
	`${sandbox.root}/.git/svarness-history.bundle`;

async function commit_of(top: string, ref: string) {
	return run_git(top, [
		'rev-parse',
		'--verify',
		'--quiet',
		`${ref}^{commit}`,
	]).then(
		(sha) => sha.trim(),
		() => undefined,
	);
}

// The repository's default branch, from origin's HEAD, else main or
// master, as a local branch or origin's copy of it.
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
			if (await commit_of(top, ref)) return { name, ref };
	}

	return undefined;
}

/** The paths of every commit reachable from `revs`, deleted ones included. */
async function history_paths(
	top: string,
	revs: readonly string[],
	signal?: AbortSignal,
) {
	const names = await run_git(
		top,
		[
			'log',
			'-m',
			'--name-only',
			'--no-renames',
			'-z',
			'--format=',
			...revs,
			'--',
		],
		{ signal },
	);

	return new Set(names.split('\0').filter(Boolean));
}

const bundle_failure = (message: string) =>
	message.split('\n')[0]?.trim() ?? '';

// The bundle of `revs` through a temporary file, or why it is too big.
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

/**
 * The history to send, or why none goes. `top` is the real path of the
 * repository, `head` its HEAD commit.
 */
export async function plan_history(input: {
	top: string;
	head: string;
	policy: Guardrails;
	/** The sandbox has the provider's upload, so a larger bundle can go. */
	upload: boolean;
	signal?: AbortSignal;
}): Promise<RepoHistory> {
	const { top, head, policy, signal } = input;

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

		// The bundle is part of what is stored, packed about as small:
		// far over the cap there is no point reading paths or writing it.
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
		// On the default branch, `main...HEAD` is empty: send HEAD alone.
		const other = found && found.name !== branch ? found : undefined;
		const revs = ['HEAD', ...(other ? [other.ref] : [])];

		const denied = [
			...(await history_paths(top, revs, signal)),
		].filter((path) => policy.denied(join(top, path), top));

		if (denied.length)
			return {
				sent: false,
				reason: `${denied.length === 1 ? '1 path that ever existed in it matches' : `${denied.length} paths that ever existed in it match`} the secrets denylist, and a bundle carries every commit`,
			};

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

// Submodules and Git LFS are not part of a bundle.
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

/**
 * Creates the sandbox's repository from the bundle, checked out at the
 * user's HEAD, with the default branch beside it. Run after `git init`
 * and the identity are set, before the working files go in.
 */
export async function send_history(
	sandbox: Sandbox,
	history: Extract<RepoHistory, { sent: true }>,
	signal?: AbortSignal,
) {
	const file = bundle_path(sandbox);

	await write_sandbox_file(sandbox, file, history.bundle, signal);

	const { branch, default: other } = history;

	// The branch name is only a ref name here; svarness stands in when
	// HEAD is detached.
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

	const result = await sandbox.shell(commands.join(' && '), {
		signal,
	});

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not take the repository's history (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);
}

/**
 * Removes paths the user deleted from the checkout, which the sandbox
 * has from the history; the files that went in are not enough to say.
 */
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

	const result = await sandbox.shell(
		`xargs -0 rm -rf -- < ${quote(list)} && rm -f ${quote(list)}`,
		{ signal },
	);

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not remove the files you deleted (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);
}

/**
 * What differs between HEAD and the commit of what the user has
 * (`base`, made by the hand-in), which is all the sandbox needs on top
 * of the history: `present` is the paths added, changed in content or
 * mode, or changed in type; `cleared` is those and the deleted paths,
 * to remove first so a file that became a folder, or a folder that
 * became a file, can be laid over the checkout.
 */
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

/** What the agent is told about the repository's history. */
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
