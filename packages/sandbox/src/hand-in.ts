// Hand-in: the repository goes into the sandbox as the user has it, its
// tracked files and the untracked ones Git does not ignore, uncommitted
// changes included, minus every path the secrets denylist matches
// (packages/local/src/guardrails.ts, docs/guardrails.md). The sandbox
// commits what arrived as its baseline; hand-back diffs against it.
//
// The sandbox's repository has the host's git history when it can be
// sent (hand-in-history.ts), and the baseline is a child of the real
// HEAD. Otherwise it is a new repository with one baseline commit.
//
// Only bytes read and checked here are uploaded: a regular file opened
// without following symlinks, inside the repository by its real path,
// not hard-linked (except where the policy allows hard-link reads). A
// symlink goes in as a symlink, never as what it points at.
import {
	default_guardrails,
	git_identity,
	identity_args,
	inside,
	placeholder_note,
	type Guardrails,
} from '@svarness/local';
import { constants } from 'node:fs';
import {
	lstat,
	mkdtemp,
	open,
	readlink,
	realpath,
	rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quote } from './files.ts';
import { run_git, repository_top, sandbox_git } from './git.ts';
import {
	changed_paths,
	history_note,
	plan_history,
	remove_paths,
	send_history,
} from './hand-in-history.ts';
import { tar_archive, type TarEntry } from './tar.ts';
import { write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

/** The baseline in the sandbox, so clean-up can hand a left-over one back. */
export const baseline_ref = 'refs/svarness/baseline';

export type Skipped = {
	path: string;
	reason: 'denylist' | 'hard link' | 'not a file';
};

export type HandIn = {
	/** The local commit the agent's changes go on: HEAD, or a commit of
	 * the uncommitted changes that went in on top of it. */
	base: string;
	/** The sandbox's commit of what arrived. */
	baseline: string;
	/** Files and symlinks uploaded. */
	files: number;
	/** Paths Git lists that stayed on this machine, and why. */
	skipped: Skipped[];
	/** Whether the sandbox has the repository's git history, and what
	 * the agent is told about it. */
	history: { sent: boolean; note: string };
	/** Set when the user has no git identity and a placeholder is used. */
	note?: string;
};

export type HandInInput = {
	/** A folder in the repository; the whole repository goes in. */
	repo: string;
	sandbox: Sandbox;
	/** The agent's name, for the commit message. */
	name: string;
	/** The policy whose denylist applies. Defaults to the shipped one. */
	guardrails?: () => Guardrails;
	signal?: AbortSignal;
};

type Collected = {
	entries: TarEntry[];
	skipped: Skipped[];
	// Tracked paths deleted from the checkout, not denylisted.
	deleted: string[];
};

type Found =
	| { kind: 'entry'; entry: TarEntry }
	| { kind: 'skipped'; reason: Skipped['reason'] }
	| { kind: 'deleted' };

const skip = (reason: Skipped['reason']): Found => ({
	kind: 'skipped',
	reason,
});

// The bytes of one listed path, or why it stays here.
async function collect_one(
	top: string,
	path: string,
	policy: Guardrails,
): Promise<Found> {
	const file = join(top, path);

	if (policy.denied(file, top)) return skip('denylist');
	const info = await lstat(file).catch(() => undefined);

	if (!info) return { kind: 'deleted' };

	if (info.isSymbolicLink())
		return {
			kind: 'entry',
			entry: { path, link: await readlink(file) },
		};

	if (!info.isFile()) return skip('not a file');

	// A folder on the way may have become a symlink since Git listed it.
	const real = await realpath(file);

	if (real !== file || !inside(real, top)) return skip('not a file');

	const handle = await open(
		file,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);

	try {
		const opened = await handle.stat();

		if (!opened.isFile()) return skip('not a file');

		if (opened.nlink > 1 && !policy.read_hard_link(file))
			return skip('hard link');

		return {
			kind: 'entry',
			entry: {
				path,
				mode: opened.mode & 0o111 ? 0o755 : 0o644,
				content: new Uint8Array(await handle.readFile()),
			},
		};
	} finally {
		await handle.close();
	}
}

async function collect(
	top: string,
	paths: readonly string[],
	policy: Guardrails,
	signal?: AbortSignal,
): Promise<Collected> {
	const collected: Collected = {
		entries: [],
		skipped: [],
		deleted: [],
	};

	for (const path of paths) {
		signal?.throwIfAborted();
		const found = await collect_one(top, path, policy);

		if (found.kind === 'deleted') collected.deleted.push(path);
		else if (found.kind === 'skipped')
			collected.skipped.push({ path, reason: found.reason });
		else collected.entries.push(found.entry);
	}

	return collected;
}

/**
 * A commit of HEAD plus the uncommitted changes that went in, made with
 * a temporary index; HEAD itself when nothing changed. Denylisted paths
 * keep HEAD's version.
 */
async function base_commit(
	top: string,
	head: string,
	paths: readonly string[],
	name: string,
	signal?: AbortSignal,
) {
	const folder = await mkdtemp(join(tmpdir(), 'svarness-hand-in-'));
	const env = { GIT_INDEX_FILE: join(folder, 'index') };

	try {
		await run_git(top, ['read-tree', head], { env, signal });

		// An empty pathspec list would add the whole checkout.
		if (paths.length)
			await run_git(
				top,
				[
					'add',
					'-A',
					'-f',
					'--pathspec-from-file=-',
					'--pathspec-file-nul',
				],
				{
					env: { ...env, GIT_LITERAL_PATHSPECS: '1' },
					input: paths.join('\0'),
					signal,
				},
			);
		const tree = (await run_git(top, ['write-tree'], { env })).trim();

		const head_tree = (
			await run_git(top, ['rev-parse', `${head}^{tree}`])
		).trim();

		if (tree === head_tree) return head;

		return (
			await run_git(
				top,
				[
					...identity_args(await git_identity(top)),
					'commit-tree',
					tree,
					'-p',
					head,
					'-m',
					`Uncommitted changes handed to agent ${name}`,
				],
				{ signal },
			)
		).trim();
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

async function sandbox_run(
	sandbox: Sandbox,
	command: string,
	signal?: AbortSignal,
) {
	const result = await sandbox.shell(command, { signal });

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not take the repository (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return result.stdout;
}

async function head_commit(top: string) {
	return run_git(top, [
		'rev-parse',
		'--verify',
		'HEAD^{commit}',
	]).then(
		(sha) => sha.trim(),
		() => {
			throw new Error(
				'This repository has no commits yet. A sandbox needs one to hand the agent’s changes back onto: make a first commit.',
			);
		},
	);
}

// The files that arrived, committed as the baseline. With history,
// nothing changed means the baseline is HEAD itself.
async function commit_baseline(
	sandbox: Sandbox,
	entries: readonly TarEntry[],
	with_history: boolean,
	signal?: AbortSignal,
) {
	const archive = `${sandbox.root}/.git/svarness-hand-in.tar`;
	const unpack = entries.length || !with_history;

	if (unpack)
		await write_sandbox_file(
			sandbox,
			archive,
			tar_archive(entries),
			signal,
		);

	const baseline = await sandbox_run(
		sandbox,
		[
			...(unpack
				? [
						'tar -xf .git/svarness-hand-in.tar',
						'rm -f .git/svarness-hand-in.tar',
					]
				: []),
			`${sandbox_git} add -A -f`,
			with_history
				? `{ git diff --cached --quiet || ${sandbox_git} commit -q --no-verify -m 'svarness baseline'; }`
				: `${sandbox_git} commit -q --no-verify --allow-empty -m 'svarness baseline'`,
			`git update-ref ${baseline_ref} HEAD`,
			'git rev-parse HEAD',
		].join(' && '),
		signal,
	);

	return baseline.trim();
}

export async function hand_in(input: HandInInput): Promise<HandIn> {
	const { sandbox, signal } = input;
	const policy = (input.guardrails ?? default_guardrails)();
	const top = await realpath(await repository_top(input.repo));

	const head = await head_commit(top);

	const listed = await run_git(top, [
		'ls-files',
		'-z',
		'--cached',
		'--others',
		'--exclude-standard',
	]);

	// HEAD's paths too, so a deletion the user staged is a deletion.
	const in_head = await run_git(top, [
		'ls-tree',
		'-r',
		'-z',
		'--name-only',
		head,
	]);

	const paths = [
		...new Set(
			[...listed.split('\0'), ...in_head.split('\0')].filter(Boolean),
		),
	];

	const { entries, skipped, deleted } = await collect(
		top,
		paths,
		policy,
		signal,
	);

	const history = await plan_history({
		top,
		head,
		policy,
		upload: sandbox.upload !== undefined,
		signal,
	});

	const base = await base_commit(
		top,
		head,
		[...entries.map((entry) => entry.path), ...deleted],
		input.name,
		signal,
	);

	// Only the user's name and email go in: commits made in the sandbox
	// are by them, and nothing else of their git config.
	const identity = await git_identity(top);

	await sandbox_run(
		sandbox,
		[
			'git init -q',
			`git config user.name ${quote(identity.name)}`,
			`git config user.email ${quote(identity.email)}`,
		].join(' && '),
		signal,
	);

	// With history, only what differs from HEAD goes up, and what the
	// user deleted or changed the type of is cleared first.
	const changes = history.sent
		? await changed_paths(top, head, base)
		: undefined;

	if (history.sent && changes) {
		await send_history(sandbox, history, signal);
		await remove_paths(sandbox, changes.cleared, signal);
	}

	const sending = changes
		? entries.filter((entry) => changes.present.has(entry.path))
		: entries;

	const baseline = await commit_baseline(
		sandbox,
		sending,
		history.sent,
		signal,
	);

	return {
		base,
		baseline,
		files: sending.length,
		skipped,
		history: { sent: history.sent, note: history_note(history) },
		...(placeholder_note(identity) && {
			note: placeholder_note(identity),
		}),
	};
}
