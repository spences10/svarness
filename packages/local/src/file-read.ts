// Reading a file with the limits the model's file tools share.
import { write_bytes } from '@svarness/domain';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { has_control, read_bytes } from './file-checks.ts';
import { coded, TooLarge } from './read-failure.ts';

// The UTF-8 text of the file at `path`, at most `limit` bytes of it.
// Symlinks are followed.
export async function read_file(
	path: string,
	signal: AbortSignal,
	limit = read_bytes,
) {
	signal.throwIfAborted();

	// Non-blocking, so opening a FIFO nobody writes to does not hang.
	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NONBLOCK,
	);

	try {
		const info = await file.stat();

		if (info.isDirectory()) throw coded('EISDIR');

		// A device, socket or FIFO has no end to read to.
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

// The text of a file that may exist: null when it does not.
export async function file_text(path: string, signal: AbortSignal) {
	try {
		return await read_file(path, signal, write_bytes);
	} catch (error) {
		// SAFETY: open rejects with a NodeJS.ErrnoException.
		if ((error as NodeJS.ErrnoException).code === 'ENOENT')
			return null;
		throw error;
	}
}
