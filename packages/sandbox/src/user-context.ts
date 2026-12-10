// The user's instruction files and skills that live outside the
// repository (for example `~/.agents/skills`), copied into a sandbox so
// the agent can read what its prompt names. They go under `user_folder`
// of the root, which the sandbox's `.git/info/exclude` lists and which
// hand-back drops host side whatever the agent does (hand-back.ts), so
// they never come back on the agent's branch.
//
// The secrets denylist applies to every file, by the path named and by
// the path it resolves to. A symlink is followed to a regular file or
// folder, as these are the user's own files (a dotfiles layout links
// them); a link that does not resolve to one, a file with other hard
// links, a device or a pipe, and anything over the limits are left out
// and plural_of. Only a copied file is named in the prompt (box-context.ts).
import { default_guardrails, type Guardrails } from '@svarness/local';
import { user_folder, type BoxCopy } from '@svarness/model';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { quote } from './files.ts';
import { tar_archive, type TarEntry } from './tar.ts';
import { write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

/** Most one file and all the files together may hold. */
export const user_file_bytes = 1024 * 1024;
export const user_total_bytes = 8 * 1024 * 1024;

/** What was left out, by what it was: a file or a folder. */
export type LeftOut = { path: string; folder: boolean };

export type UserCopied = {
	/** The paths under the root that arrived. */
	copied: Set<string>;
	left_out: LeftOut[];
	/** What the coordinator is told of it. */
	notes: string[];
};

type Walked = {
	entries: TarEntry[];
	bytes: number;
	left_out: LeftOut[];
	// The real folders walked, so a link back into one ends the walk.
	seen: Set<string>;
};

const leave = (into: Walked, path: string, folder: boolean) =>
	void into.left_out.push({ path, folder });

// The regular files under `path` (a name as the user has it), by their
// real paths, that the policy and the limits allow.
async function walk(
	path: string,
	to: string,
	roots: { named: string; real: string },
	policy: Guardrails,
	into: Walked,
) {
	const real = await realpath(path).catch(() => undefined);

	const info = real
		? await lstat(real).catch(() => undefined)
		: undefined;

	if (!real || !info) return leave(into, path, false);

	if (
		policy.denied(path, roots.named) ||
		policy.denied(real, roots.real)
	)
		return leave(into, path, info.isDirectory());

	if (info.isDirectory()) {
		if (into.seen.has(real)) return leave(into, path, true);
		into.seen.add(real);

		for (const name of await readdir(real))
			await walk(
				join(path, name),
				`${to}/${name}`,
				roots,
				policy,
				into,
			);

		return;
	}

	if (!info.isFile() || info.nlink > 1)
		return leave(into, path, false);

	// Opened without following a link, and read from the descriptor, so
	// a link swapped in since the path was resolved is not followed.
	const handle = await open(
		real,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	).catch(() => undefined);

	if (!handle) return leave(into, path, false);

	try {
		const opened = await handle.stat();

		if (
			!opened.isFile() ||
			opened.nlink > 1 ||
			opened.size > user_file_bytes ||
			into.bytes + opened.size > user_total_bytes
		)
			return leave(into, path, false);

		const content = new Uint8Array(await handle.readFile());

		into.bytes += content.length;
		into.entries.push({
			path: to,
			mode: opened.mode & 0o111 ? 0o755 : 0o644,
			content,
		});
	} finally {
		await handle.close();
	}
}

/**
 * Copies `copies` into the sandbox under its root and has its git
 * ignore `user_folder`. Returns what arrived and what was left out.
 */
export async function copy_user_context(
	sandbox: Sandbox,
	copies: readonly BoxCopy[],
	options: {
		guardrails?: () => Guardrails;
		signal?: AbortSignal;
	} = {},
): Promise<UserCopied> {
	const policy = (options.guardrails ?? default_guardrails)();

	const found: Walked = {
		entries: [],
		bytes: 0,
		left_out: [],
		seen: new Set(),
	};

	for (const copy of copies) {
		found.seen = new Set();
		const real = await realpath(copy.from).catch(() => undefined);

		const info = real
			? await lstat(real).catch(() => undefined)
			: undefined;

		const folder = info?.isDirectory() ?? false;
		const unit = real ?? copy.from;

		await walk(
			copy.from,
			copy.to,
			{
				named: folder ? copy.from : dirname(copy.from),
				real: folder ? unit : dirname(unit),
			},
			policy,
			found,
		);
	}

	const copied = new Set(found.entries.map((entry) => entry.path));

	const done = (): UserCopied => {
		const result = { copied, left_out: found.left_out };

		return { ...result, notes: user_context_notes(copies, result) };
	};

	if (!copied.size) return done();

	const archive = `${sandbox.root}/.git/svarness-user-context.tar`;

	await write_sandbox_file(
		sandbox,
		archive,
		tar_archive(found.entries),
		options.signal,
	);

	const result = await sandbox.shell(
		[
			'tar -xf .git/svarness-user-context.tar',
			'rm -f .git/svarness-user-context.tar',
			'mkdir -p .git/info',
			`echo ${quote(`/${user_folder}/`)} >> .git/info/exclude`,
		].join(' && '),
		{ signal: options.signal },
	);

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not take the user's skills and instructions (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return done();
}

const plural_of = (n: number, noun: string) =>
	`${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * What the coordinator is told: the files that were copied, by top-level
 * item, and how many were left out, as files and folders.
 */
export function user_context_notes(
	copies: readonly Pick<BoxCopy, 'main' | 'label' | 'skill'>[],
	result: Pick<UserCopied, 'copied' | 'left_out'>,
) {
	const arrived = copies.filter((copy) =>
		result.copied.has(copy.main),
	);

	const files = arrived.flatMap((c) => (c.skill ? [] : [c.label]));
	const skills = arrived.flatMap((c) => (c.skill ? [c.label] : []));

	const notes: string[] = [];

	if (arrived.length)
		notes.push(
			'Copied to the sandbox: ' +
				[
					...files,
					...(skills.length ? [`skills ${skills.join(', ')}`] : []),
				].join('; ') +
				'.',
		);

	const folders = result.left_out.filter((l) => l.folder).length;
	const left = result.left_out.length - folders;

	if (result.left_out.length)
		notes.push(
			`Not copied to the sandbox (secrets denylist, size, links that lead nowhere, hard links, special files): ${[
				left ? plural_of(left, 'file') : '',
				folders ? plural_of(folders, 'folder') : '',
			]
				.filter(Boolean)
				.join(' and ')}.`,
		);

	return notes;
}
