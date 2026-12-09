// Reading a file through a pinned directory descriptor, with the limits and
// checks the model's file tools share.
import { constants } from 'node:fs';
import { lstat, open, type FileHandle } from 'node:fs/promises';
import {
	has_control,
	read_bytes,
	write_bytes,
} from './file-checks.ts';
import { coded, TooLarge } from './read-failure.ts';

// Node has no openat API. Walk from pinned directory descriptors so that replacing an
// intermediate directory with a symlink between checks cannot redirect the next open.
export function descriptor(dir: FileHandle) {
	return (
		(process.platform === 'linux' ? '/proc/self/fd/' : '/dev/fd/') +
		dir.fd
	);
}

export async function read_file(
	dir: FileHandle,
	name: string,
	signal: AbortSignal,
	limit = read_bytes,
	// Read a file with several hard links. Never for writes.
	hard_links = false,
) {
	const path = `${descriptor(dir)}/${name}`;

	// Reject devices, sockets and FIFOs without opening them. Recheck the opened file as well.
	const kind = await lstat(path);

	if (kind.isDirectory()) throw coded('EISDIR');

	if (!kind.isFile())
		throw new Error(
			'Expected a regular file, not a symlink or special file.',
		);
	signal.throwIfAborted();

	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);

	try {
		const info = await file.stat();

		if (!info.isFile()) throw new Error('Expected a regular file.');

		// A public-looking name can otherwise be a hard link to a private or outside file.
		if (info.nlink === 0 || (info.nlink > 1 && !hard_links))
			throw new Error(
				'Cannot read a file with multiple or removed links.',
			);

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
export async function file_text(
	dir: FileHandle,
	name: string,
	signal: AbortSignal,
) {
	try {
		await lstat(`${descriptor(dir)}/${name}`);
	} catch (error) {
		// SAFETY: lstat rejects with a NodeJS.ErrnoException.
		if ((error as NodeJS.ErrnoException).code === 'ENOENT')
			return null;
		throw error;
	}

	return read_file(dir, name, signal, write_bytes);
}
