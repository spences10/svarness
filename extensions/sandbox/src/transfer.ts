import { posix } from 'node:path';
import {
	check_script,
	guest_file_script,
	quote,
	run_script,
} from './files.ts';
import type { Sandbox } from './types.ts';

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

export async function write_sandbox_file(
	sandbox: Pick<Sandbox, 'shell' | 'upload'>,
	path: string,
	content: Uint8Array,
	signal?: AbortSignal,
) {
	const part = quote(`${path}.part`);

	await shell_step(
		sandbox,
		`mkdir -p -- ${quote(posix.dirname(path))} && : > ${part}`,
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

	return Buffer.from(
		await download_file(sandbox, checked.trim(), signal),
	);
}

export async function shell_read_file(
	sandbox: Pick<Sandbox, 'shell' | 'root' | 'download'>,
	path: string,
	max_bytes: number,
	signal?: AbortSignal,
) {
	const absolute = posix.resolve(sandbox.root, path);
	const too_large = `Size limit is ${max_bytes} bytes; select a smaller file.`;

	const output = await run_script(
		sandbox,
		guest_file_script,
		[sandbox.root, absolute, String(max_bytes)],
		signal,
		new Map([
			[5, 'Expected a regular file.'],
			[6, too_large],
		]),
	);

	const resolved = output.slice(0, -1);
	const content = await download_file(sandbox, resolved, signal);

	if (content.length > max_bytes) throw new Error(too_large);

	return { path: resolved, content };
}

async function download_file(
	sandbox: Pick<Sandbox, 'shell' | 'download'>,
	resolved: string,
	signal?: AbortSignal,
) {
	if (sandbox.download) return sandbox.download(resolved, signal);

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
			`${resolved} changed while it was read: expected ${size} bytes, got ${content.length}.`,
		);

	return content;
}
