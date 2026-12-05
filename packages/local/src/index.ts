import type { Workspace } from '@sth/core';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath, rename, rm } from 'node:fs/promises';
import {
	dirname,
	isAbsolute,
	relative,
	resolve,
	sep,
} from 'node:path';
import { run_check } from './check';
export { describe_command } from './check';
export { create_workspace_tools } from './workspace-tools';

export async function local_workspace(
	cwd: string,
	target: string,
	check_argv: readonly string[],
): Promise<Workspace> {
	const root = await realpath(cwd);
	const file = resolve(root, target);
	const rel = relative(root, file);
	if (
		!rel ||
		isAbsolute(rel) ||
		rel === '..' ||
		rel.startsWith(`..${sep}`)
	)
		throw new Error('Select a file inside the workspace.');
	const snapshot = async (path: string) => {
		if (path !== target) throw new Error('Not the selected file.');
		if ((await realpath(file)) !== file)
			throw new Error(
				'Select the actual file rather than a symlink.',
			);
		const handle = await open(
			file,
			constants.O_RDONLY |
				constants.O_NOFOLLOW |
				constants.O_NONBLOCK,
		);
		try {
			const stat = await handle.stat();
			if (!stat.isFile())
				throw new Error('Select a regular text file.');
			const bytes = await handle.readFile();
			if (bytes.includes(0))
				throw new Error('Expected UTF-8 text, not binary data.');
			return {
				text: new TextDecoder('utf-8', {
					fatal: true,
					ignoreBOM: true,
				}).decode(bytes),
				mode: stat.mode & 0o777,
			};
		} finally {
			await handle.close();
		}
	};
	return {
		async read(path) {
			return (await snapshot(path)).text;
		},
		async apply({ path, before, after }) {
			if (path !== target) throw new Error('Not the selected file.');
			const temp = resolve(dirname(file), `.sth-${randomUUID()}.tmp`);
			let created = false;
			try {
				const original = await snapshot(path);
				if (original.text !== before) return 'stale';
				const handle = await open(temp, 'wx', 0o600);
				created = true;
				try {
					await handle.writeFile(after);
					await handle.chmod(original.mode);
				} finally {
					await handle.close();
				}
				// Recheck after preparing the replacement, immediately before publishing it.
				if ((await snapshot(path)).text !== before) return 'stale';
				await rename(temp, file);
				created = false;
				return 'applied';
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === 'ENOENT')
					return 'stale';
				throw error;
			} finally {
				if (created) await rm(temp, { force: true });
			}
		},
		check: (signal) => run_check(root, check_argv, signal),
	};
}
