// The model's writes in a sandbox: the `WorkspaceWriter` a Conversation
// takes, compare-and-swap as on the user's machine. `resolve` never asks
// for review: the sandbox is the boundary.
import type { WorkspaceWriter } from '@svarness/core';
import { file_error, write_bytes } from '@svarness/local';
import { createHash, randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import {
	read_script,
	remove_script,
	resolve_script,
	run_script,
	script_command,
	script_error,
	swap_script,
} from './files.ts';
import { utf8_text, type SandboxPaths } from './paths.ts';
import { write_sandbox_file } from './transfer.ts';
import type { Sandbox } from './types.ts';

// What a compare-and-swap script compares: the SHA-256 of the text, or
// `-` for a file that does not exist.
const fingerprint = (text: string | null) =>
	text === null
		? '-'
		: createHash('sha256').update(text, 'utf8').digest('hex');

const too_large = `Size limit is ${write_bytes} bytes.`;

export function create_sandbox_writer(
	sandbox: Sandbox,
	paths: SandboxPaths,
): WorkspaceWriter {
	const { root, allowed, file_path } = paths;

	// Runs a compare-and-swap script; exit 9 means the file changed.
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
			const output = await run_script(
				sandbox,
				resolve_script,
				[root, file_path(path)],
				signal,
				new Map([[5, file_error]]),
			);

			return {
				path: posix.relative(root, allowed(output.trim())),
				review: false,
			};
		},
		async snapshot(path, signal) {
			const result = await sandbox.shell(
				script_command(read_script, [
					root,
					file_path(path),
					String(write_bytes),
				]),
				{ signal },
			);

			if (result.exit_code === 3) return null;

			if (result.exit_code !== 0)
				throw script_error(result, new Map([[6, too_large]]));
			const split = result.stdout.indexOf('\n');

			allowed(result.stdout.slice(0, split));

			return utf8_text(
				Buffer.from(result.stdout.slice(split + 1), 'base64'),
			);
		},
		async write(path, before, after, signal) {
			const file = file_path(path);

			if (after.length > write_bytes) throw new Error(too_large);

			const staged = posix.join(
				posix.dirname(file),
				`.svarness-${randomUUID()}.tmp`,
			);

			await write_sandbox_file(
				sandbox,
				staged,
				new TextEncoder().encode(after),
				signal,
			);

			return swap(
				swap_script,
				[root, file, staged, fingerprint(before)],
				signal,
			);
		},
		remove: (path, expected, signal) =>
			swap(
				remove_script,
				[root, file_path(path), fingerprint(expected)],
				signal,
			),
	};
}
