// The user's instruction files and skills that live outside the
// repository (for example `~/.agents/skills`), copied into a sandbox so
// the agent can read what its prompt names. They go under a folder of
// the root that the sandbox's git ignores (`.git/info/exclude`), so they
// never appear in the agent's diff or commits and are not handed back.
// The secrets denylist applies to every file, as it does to the hand-in;
// symlinks and files that are not regular are left out.
import { default_guardrails, type Guardrails } from '@svarness/local';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { quote } from './files.ts';
import { tar_archive, type TarEntry } from './tar.ts';
import { write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

/** A file or folder on this machine and where it goes, relative to the root. */
export type UserCopy = { from: string; to: string };

/** Most one file and all the files together may hold. */
export const user_file_bytes = 1024 * 1024;
export const user_total_bytes = 8 * 1024 * 1024;

type Walked = {
	entries: TarEntry[];
	bytes: number;
	left_out: string[];
};

// The regular files under `from` that the policy and the limits allow.
async function walk(
	path: string,
	to: string,
	top: string,
	policy: Guardrails,
	into: Walked,
) {
	const info = await lstat(path).catch(() => undefined);

	if (!info || info.isSymbolicLink()) return;

	if (policy.denied(path, top)) return void into.left_out.push(path);

	if (info.isDirectory()) {
		for (const name of await readdir(path))
			await walk(
				join(path, name),
				`${to}/${name}`,
				top,
				policy,
				into,
			);

		return;
	}

	if (!info.isFile() || info.nlink > 1) return;

	if (
		info.size > user_file_bytes ||
		into.bytes + info.size > user_total_bytes
	)
		return void into.left_out.push(path);

	into.bytes += info.size;
	into.entries.push({
		path: to,
		mode: info.mode & 0o111 ? 0o755 : 0o644,
		content: new Uint8Array(await readFile(path)),
	});
}

/**
 * Copies `copies` into the sandbox under its root and has git ignore
 * the folders they go in. Returns the paths left out (denylist, size).
 */
export async function copy_user_context(
	sandbox: Sandbox,
	copies: readonly UserCopy[],
	options: {
		guardrails?: () => Guardrails;
		signal?: AbortSignal;
	} = {},
) {
	const policy = (options.guardrails ?? default_guardrails)();
	const found: Walked = { entries: [], bytes: 0, left_out: [] };

	for (const copy of copies) {
		const info = await lstat(copy.from).catch(() => undefined);

		await walk(
			copy.from,
			copy.to,
			info?.isDirectory() ? copy.from : dirname(copy.from),
			policy,
			found,
		);
	}

	if (!found.entries.length) return found.left_out;

	const folders = [...new Set(copies.map((c) => c.to.split('/')[0]))];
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
			...folders.map(
				(folder) =>
					`echo ${quote(`/${folder}/`)} >> .git/info/exclude`,
			),
		].join(' && '),
		{ signal: options.signal },
	);

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not take the user's skills and instructions (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return found.left_out;
}
