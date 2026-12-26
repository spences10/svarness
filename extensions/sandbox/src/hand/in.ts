import { constants } from 'node:fs';
import { lstat, open, readlink, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import type { Sandbox } from '../contracts.ts';
import { quote } from '../files.ts';
import {
	commit_index,
	ref_commit,
	repository_top,
	run_git,
	sandbox_git,
	type Checkout,
	type GitHelpers,
} from '../git.ts';
import { tar_archive, type TarEntry } from '../tar.ts';
import { shell_step, write_sandbox_file } from '../transfer.ts';
import {
	changed_paths,
	history_note,
	plan_history,
	remove_paths,
	send_history,
} from './in-history.ts';

export const baseline_ref = 'refs/svarness/baseline';

type Skipped = { path: string; reason: 'not a file' };

export type HandIn = {
	/** The committed checkout at launch; the only parent of returned work. */
	head: string;
	/** Private snapshot including local edits, for applying the sandbox diff. */
	snapshot: string;
	baseline: string;
	files: number;
	skipped: Skipped[];
	history: { sent: boolean; note: string };
	note?: string;
};

type HandInInput = {
	helpers: GitHelpers;
	repo: string;
	sandbox: Sandbox;
	name: string;
	signal?: AbortSignal;
};

type Collected = {
	entries: TarEntry[];
	skipped: Skipped[];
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

async function collect_one(
	top: string,
	path: string,
	inside: GitHelpers['inside'],
): Promise<Found> {
	const file = join(top, path);
	const info = await lstat(file).catch(() => undefined);

	if (!info) return { kind: 'deleted' };

	if (info.isSymbolicLink())
		return {
			kind: 'entry',
			entry: { path, link: await readlink(file) },
		};

	if (!info.isFile()) return skip('not a file');

	const real = await realpath(file);

	if (real !== file || !inside(real, top)) return skip('not a file');

	const handle = await open(
		file,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);

	try {
		const opened = await handle.stat();

		if (!opened.isFile()) return skip('not a file');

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
	top: Checkout,
	head: string,
	inside: GitHelpers['inside'],
	signal?: AbortSignal,
): Promise<Collected> {
	const listed = await run_git(top, [
		'ls-files',
		'-z',
		'--cached',
		'--others',
		'--exclude-standard',
	]);

	const in_head = await run_git(top, [
		'ls-tree',
		'-r',
		'-z',
		'--name-only',
		head,
	]);

	const paths = new Set(
		[...listed.split('\0'), ...in_head.split('\0')].filter(Boolean),
	);

	const collected: Collected = {
		entries: [],
		skipped: [],
		deleted: [],
	};

	for (const path of paths) {
		signal?.throwIfAborted();
		const found = await collect_one(top.cwd, path, inside);

		if (found.kind === 'deleted') collected.deleted.push(path);
		else if (found.kind === 'skipped')
			collected.skipped.push({ path, reason: found.reason });
		else collected.entries.push(found.entry);
	}

	return collected;
}

export const snapshot_subject = (name: string) =>
	`Uncommitted changes handed to agent ${name}`;

function base_commit(
	top: Checkout,
	head: string,
	paths: readonly string[],
	name: string,
	author: readonly string[],
	signal?: AbortSignal,
) {
	return commit_index(
		top,
		{ parent: head },
		snapshot_subject(name),
		author,
		async (env) => {
			if (!paths.length) return;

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
		},
		signal,
	);
}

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

	const baseline = await shell_step(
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
		'take the repository',
	);

	return baseline.trim();
}

export async function hand_in(input: HandInInput): Promise<HandIn> {
	const { helpers, sandbox, signal } = input;
	const top = await repository_top(input.repo, helpers);
	const head = await ref_commit(top, 'HEAD');

	if (!head)
		throw new Error(
			'This repository has no commits yet. A sandbox needs one to hand the agent’s changes back onto: make a first commit.',
		);

	const { entries, skipped, deleted } = await collect(
		top,
		head,
		helpers.inside,
		signal,
	);

	const history = await plan_history({
		top,
		head,
		upload: sandbox.upload !== undefined,
		signal,
	});

	const identity = await helpers.git_identity(top.cwd);

	const snapshot = await base_commit(
		top,
		head,
		[...entries.map((entry) => entry.path), ...deleted],
		input.name,
		identity.args,
		signal,
	);

	await shell_step(
		sandbox,
		[
			'git init -q',
			`git config user.name ${quote(identity.name)}`,
			`git config user.email ${quote(identity.email)}`,
		].join(' && '),
		signal,
		'take the repository',
	);

	const changes = history.sent
		? await changed_paths(top, head, snapshot)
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
		head,
		snapshot,
		baseline,
		files: sending.length,
		skipped,
		history: { sent: history.sent, note: history_note(history) },
		...(identity.note && { note: identity.note }),
	};
}
