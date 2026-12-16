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
	run_script,
	script_command,
	script_error,
	ScriptFailure,
	swap_script,
} from './files.ts';
import type { SandboxPaths } from './paths.ts';
import { write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

const fingerprint = (text: string | null) =>
	text === null
		? '-'
		: createHash('sha256').update(text, 'utf8').digest('hex');

export function create_sandbox_writer(
	sandbox: Sandbox,
	paths: SandboxPaths,
): WorkspaceWriter {
	const { root, file_path } = paths;

	async function swap(
		script: string,
		args: string[],
		signal: AbortSignal,
	) {
		const result = await sandbox.shell(script_command(script, args), {
			signal,
		});

		if (result.exit_code === 9) return 'stale' as const;

		if (result.exit_code !== 0) throw script_error(result);

		return 'applied' as const;
	}

	return {
		async resolve(path, signal) {
			const file = await run_script(
				sandbox,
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
				if (error instanceof ScriptFailure && error.exit_code === 3)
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

			await write_sandbox_file(sandbox, staged, bytes, signal);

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
