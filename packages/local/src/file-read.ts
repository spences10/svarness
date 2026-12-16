import { write_bytes } from '@svarness/domain';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { has_control, read_bytes } from './file-checks.ts';
import { coded, TooLarge } from './read-failure.ts';

export async function read_file(
	path: string,
	signal: AbortSignal,
	limit = read_bytes,
) {
	signal.throwIfAborted();

	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NONBLOCK,
	);

	try {
		const info = await file.stat();

		if (info.isDirectory()) throw coded('EISDIR');

		if (!info.isFile()) throw new Error('Expected a regular file.');

		if (info.size > limit) throw new TooLarge(limit);
		const buffer = Buffer.alloc(limit + 1);
		let count = 0;

		while (count < buffer.length) {
			signal.throwIfAborted();

			const chunk = await file.read(
				buffer,
				count,
				buffer.length - count,
				count,
			);

			if (!chunk.bytesRead) break;
			count += chunk.bytesRead;
		}

		signal.throwIfAborted();

		if (count > limit) throw new TooLarge(limit);

		try {
			const value = new TextDecoder('utf-8', {
				fatal: true,
				ignoreBOM: true,
			}).decode(buffer.subarray(0, count));

			if (has_control(value, true)) throw new Error();

			return value;
		} catch {
			throw new Error('Expected UTF-8 text, not binary data.');
		}
	} finally {
		await file.close();
	}
}

export async function file_text(path: string, signal: AbortSignal) {
	try {
		return await read_file(path, signal, write_bytes);
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			error.code === 'ENOENT'
		)
			return null;
		throw error;
	}
}
