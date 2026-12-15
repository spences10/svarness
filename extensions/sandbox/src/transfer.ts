// Moving files of any size in and out of a sandbox, with the provider's
// bulk upload and download when it has them and shell commands when it
// does not. Ported from werker's transfer.ts (MIT).
import { check_script, quote, run_script } from './files.ts';
import type { Sandbox } from './types.ts';

/**
 * Bytes sent or fetched by one command. A chunk travels as base64 in
 * the command or its output, so it stays far below what one argument
 * and one command's output may hold on every provider.
 */
export const write_chunk_bytes = 48 * 1024;
export const read_chunk_bytes = 4 * 1024 * 1024;

export async function shell_step(
	sandbox: Pick<Sandbox, 'shell'>,
	command: string,
	signal?: AbortSignal,
	action = 'move a file',
) {
	const result = await sandbox.shell(command, { signal });

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not ${action} (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return result.stdout;
}

/**
 * Writes a file of any size into a sandbox at an absolute path, making
 * its folder. It is written beside its final path and moved there when
 * every byte has arrived, so a reader never sees half a file.
 */
export async function write_sandbox_file(
	sandbox: Pick<Sandbox, 'shell' | 'upload'>,
	path: string,
	content: Uint8Array,
	signal?: AbortSignal,
) {
	const part = quote(`${path}.part`);

	await shell_step(
		sandbox,
		`mkdir -p "$(dirname ${quote(path)})" && : > ${part}`,
		signal,
	);

	if (sandbox.upload && content.length > write_chunk_bytes)
		await sandbox.upload(`${path}.part`, content, signal);
	else
		for (
			let offset = 0;
			offset < content.length;
			offset += write_chunk_bytes
		) {
			const chunk = Buffer.from(
				content.subarray(offset, offset + write_chunk_bytes),
			).toString('base64');

			await shell_step(
				sandbox,
				`printf '%s' '${chunk}' | base64 -d >> ${part}`,
				signal,
			);
		}

	await shell_step(
		sandbox,
		`[ "$(wc -c < ${part})" -eq ${content.length} ] && mv ${part} ${quote(path)}`,
		signal,
	);
}

/**
 * Reads a file under the sandbox's root of any size up to `max_bytes`,
 * with the provider's download when it has one and 4 MB a command when
 * it does not.
 */
export async function read_sandbox_file(
	sandbox: Pick<Sandbox, 'shell' | 'root' | 'download'>,
	path: string,
	max_bytes: number,
	signal?: AbortSignal,
) {
	const checked = await run_script(
		sandbox,
		check_script,
		[sandbox.root, path, String(max_bytes)],
		signal,
		new Map([[6, `${path} is larger than ${max_bytes} bytes.`]]),
	);

	const resolved = checked.trim();

	if (sandbox.download)
		return Buffer.from(await sandbox.download(resolved, signal));

	const size = Number(
		(
			await shell_step(sandbox, `wc -c < ${quote(resolved)}`, signal)
		).trim(),
	);

	const chunks: Buffer[] = [];

	for (let offset = 0; offset < size; offset += read_chunk_bytes) {
		const encoded = await shell_step(
			sandbox,
			`dd if=${quote(resolved)} bs=${read_chunk_bytes} skip=${offset / read_chunk_bytes} count=1 2>/dev/null | base64 | tr -d '\\n'`,
			signal,
		);

		chunks.push(Buffer.from(encoded, 'base64'));
	}

	const content = Buffer.concat(chunks);

	if (content.length !== size)
		throw new Error(
			`${path} changed while it was read: expected ${size} bytes, got ${content.length}.`,
		);

	return content;
}
