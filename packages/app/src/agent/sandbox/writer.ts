import type { SandboxRemote } from '@svarness/domain/extension-sandbox';
import type { WorkspaceWriter } from '@svarness/domain';
import {
	file_error,
	inside,
	utf8_text,
	writable_bytes,
} from '@svarness/local';
import { createHash, randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import {
	remove_script,
	resolve_script,
	swap_script,
} from './files.ts';
import type { SandboxPaths } from './paths.ts';

const fingerprint = (text: string | null) =>
	text === null
		? '-'
		: createHash('sha256').update(text, 'utf8').digest('hex');

export function create_sandbox_writer(
	sandbox: SandboxRemote,
	paths: SandboxPaths,
): WorkspaceWriter {
	const { root, file_path } = paths;

	async function swap(
		script: string,
		args: string[],
		signal: AbortSignal,
	) {
		try {
			await sandbox.file_script(script, args, signal);

			return 'applied' as const;
		} catch (error) {
			if (
				error instanceof Error &&
				'exit_code' in error &&
				error.exit_code === 9
			)
				return 'stale' as const;
			throw error;
		}
	}

	return {
		async resolve(path, signal) {
			const file = await sandbox.file_script(
				resolve_script,
				[await file_path(path, signal)],
				signal,
				new Map([[5, file_error]]),
			);

			return {
				path: inside(file, root) ? posix.relative(root, file) : file,
			};
		},
		async snapshot(path, signal) {
			try {
				const file = await file_path(path, signal);

				return utf8_text(await paths.content(file, signal));
			} catch (error) {
				if (
					error instanceof Error &&
					'exit_code' in error &&
					error.exit_code === 3
				)
					return null;
				throw error;
			}
		},
		async write(path, before, after, signal) {
			const file = await file_path(path, signal);
			const bytes = writable_bytes(after);

			const staged = posix.join(
				posix.dirname(file),
				`.svarness-${randomUUID()}.tmp`,
			);

			await sandbox.write_file(staged, bytes, signal);

			return swap(
				swap_script,
				[file, staged, fingerprint(before)],
				signal,
			);
		},
		remove: async (path, expected, signal) =>
			swap(
				remove_script,
				[await file_path(path, signal), fingerprint(expected)],
				signal,
			),
	};
}
