import type { SandboxCopy } from '@svarness/domain/extension-sandbox';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { quote } from './files.ts';
import { tar_archive, type TarEntry } from './tar.ts';
import { shell_step, write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

export const user_folder = '.svarness-user';
export const user_file_bytes = 1024 * 1024;
export const user_total_bytes = 8 * 1024 * 1024;

export type LeftOut = { path: string; folder: boolean };

export type UserCopied = {
	copied: Set<string>;
	left_out: LeftOut[];
	notes: string[];
};

type Walked = {
	entries: TarEntry[];
	bytes: number;
	left_out: LeftOut[];
	seen: Set<string>;
};

const leave = (into: Walked, path: string, folder: boolean) =>
	void into.left_out.push({ path, folder });

async function walk(path: string, to: string, into: Walked) {
	const real = await realpath(path).catch(() => undefined);

	const info = real
		? await lstat(real).catch(() => undefined)
		: undefined;

	if (!real || !info) return leave(into, path, false);

	if (info.isDirectory()) {
		if (into.seen.has(real)) return leave(into, path, true);
		into.seen.add(real);

		for (const name of await readdir(real))
			await walk(join(path, name), `${to}/${name}`, into);

		return;
	}

	if (!info.isFile()) return leave(into, path, false);

	const handle = await open(
		real,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	).catch(() => undefined);

	if (!handle) return leave(into, path, false);

	try {
		const opened = await handle.stat();

		if (
			!opened.isFile() ||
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

export async function copy_user_context(
	sandbox: Sandbox,
	copies: readonly SandboxCopy[],
	options: { signal?: AbortSignal } = {},
): Promise<UserCopied> {
	const found: Walked = {
		entries: [],
		bytes: 0,
		left_out: [],
		seen: new Set(),
	};

	for (const copy of copies) {
		found.seen = new Set();
		await walk(copy.from, copy.to, found);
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

	await shell_step(
		sandbox,
		[
			'tar -xf .git/svarness-user-context.tar',
			'rm -f .git/svarness-user-context.tar',
			'mkdir -p .git/info',
			`echo ${quote(`/${user_folder}/`)} >> .git/info/exclude`,
		].join(' && '),
		options.signal,
		"take the user's skills and instructions",
	);

	return done();
}

const plural_of = (n: number, noun: string) =>
	`${n} ${noun}${n === 1 ? '' : 's'}`;

export function user_context_notes(
	copies: readonly Pick<SandboxCopy, 'main' | 'label' | 'skill'>[],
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
			`Not copied to the sandbox (size, links that lead nowhere, special files): ${[
				left ? plural_of(left, 'file') : '',
				folders ? plural_of(folders, 'folder') : '',
			]
				.filter(Boolean)
				.join(' and ')}.`,
		);

	return notes;
}
