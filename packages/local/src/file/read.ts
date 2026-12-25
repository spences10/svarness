import { has_code, ToolFailure } from '@svarness/core';
import {
	image_header_bytes,
	list_entries,
	read_page_bytes,
	read_page_lines,
	type DetectImage,
	type ReadOptions,
	type WorkspaceListEntry,
	type WorkspaceListPage,
} from '@svarness/domain';
import { constants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { coded } from '../read-failure.ts';

async function with_regular_file<T>(
	path: string,
	signal: AbortSignal,
	read: (file: FileHandle, size: number) => Promise<T>,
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
		const result = await read(file, info.size);
		signal.throwIfAborted();

		return result;
	} finally {
		await file.close();
	}
}

function utf8_decoder() {
	return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
}

export function utf8_text(bytes?: Uint8Array, decoder?: TextDecoder) {
	try {
		return (decoder ?? utf8_decoder()).decode(bytes, {
			stream: !!decoder && !!bytes,
		});
	} catch {
		throw new Error('Expected UTF-8 text, not binary data.');
	}
}

export function read_full_text(path: string, signal: AbortSignal) {
	return with_regular_file(path, signal, async (file) =>
		utf8_text(await file.readFile({ signal })),
	);
}

export async function file_text(path: string, signal: AbortSignal) {
	try {
		return await read_full_text(path, signal);
	} catch (error) {
		if (has_code(error, 'ENOENT')) return null;
		throw error;
	}
}

export function image_from_bytes(
	bytes: Uint8Array,
	detect: DetectImage,
) {
	const mime = detect(bytes);

	if (mime)
		return {
			mime,
			data: Buffer.from(
				bytes.buffer,
				bytes.byteOffset,
				bytes.byteLength,
			).toString('base64'),
		};
}

export function read_image(
	path: string,
	signal: AbortSignal,
	detect: DetectImage,
) {
	return with_regular_file(path, signal, async (file) => {
		const header = Buffer.alloc(image_header_bytes);

		const { bytesRead: count } = await file.read(
			header,
			0,
			header.length,
			0,
		);

		if (detect(header.subarray(0, count)))
			return image_from_bytes(
				await file.readFile({ signal }),
				detect,
			);
	});
}

export function read_file(
	path: string,
	signal: AbortSignal,
	options?: ReadOptions,
) {
	return with_regular_file(path, signal, (file, size) =>
		read_page(
			file.createReadStream({
				autoClose: false,
				end: size ? size - 1 : undefined,
			}),
			signal,
			options,
		),
	);
}

// Keep only the requested page, but count lines to EOF for the next offset.
export async function read_page(
	chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
	signal: AbortSignal,
	{ offset = 1, limit = read_page_lines }: ReadOptions = {},
) {
	const decoder = utf8_decoder();
	const lines: string[] = [];
	const count = Math.min(limit, read_page_lines);
	let line = 1;
	let pending = '';
	let bytes = 0;

	function scan(text: string, last = false) {
		let start = 0;

		for (;;) {
			const newline = text.indexOf('\n', start);

			if (
				line >= offset &&
				lines.length < count &&
				bytes <= read_page_bytes
			) {
				const part = text.slice(
					start,
					newline < 0 ? text.length : newline,
				);

				bytes += Buffer.byteLength(part);

				if (bytes <= read_page_bytes) {
					pending += part;

					if (newline >= 0 || last) {
						lines.push(pending);
						pending = '';
						bytes++;
					}
				}
			}

			if (newline < 0) return;
			line++;
			start = newline + 1;
		}
	}

	for await (const chunk of chunks) {
		signal.throwIfAborted();
		scan(utf8_text(chunk, decoder));
	}

	signal.throwIfAborted();
	scan(utf8_text(undefined, decoder), true);

	if (offset > line)
		throw new ToolFailure(
			`Offset ${offset} is beyond end of file (${line} lines total).`,
		);

	if (!lines.length)
		return `[Line ${offset} exceeds the ${read_page_bytes} byte limit. Use run_command to read part of this line.]`;

	const content = lines.join('\n');
	const next = offset + lines.length;

	if (next > line) return content;

	return `${content}\n\n[Showing lines ${offset}-${next - 1} of ${line}. Use offset=${next} to continue.]`;
}

export function list_entry_label(entry: WorkspaceListEntry) {
	return entry.name + (entry.directory ? '/' : '');
}

// One page of entries, sorted as the model reads them, with the text that
// says whether the limit or the byte cap left more behind.
function list_slice<T>(
	entries: T[],
	label: (entry: T) => string,
	limit: number,
) {
	entries.sort((a, b) =>
		label(a).toLowerCase().localeCompare(label(b).toLowerCase()),
	);
	const shown: T[] = [];
	let bytes = 0;

	const page = (text: string, truncated: boolean) => ({
		text,
		shown,
		truncated,
	});

	for (const entry of entries) {
		if (shown.length === limit)
			return page(
				`${shown.map(label).join('\n')}\n\n[Entry limit ${limit} reached. Use limit=${limit * 2} for more.]`,
				true,
			);
		bytes += Buffer.byteLength(label(entry)) + (shown.length ? 1 : 0);

		if (bytes > read_page_bytes)
			return page(
				`${shown.map(label).join('\n')}\n\n[${read_page_bytes} byte limit reached.]`,
				true,
			);
		shown.push(entry);
	}

	return page(
		shown.map(label).join('\n') || '(no visible entries)',
		false,
	);
}

export function list_page(entries: string[], limit = list_entries) {
	return list_slice(entries, (entry) => entry, limit).text;
}

export function list_entry_page(
	entries: WorkspaceListEntry[],
	limit = list_entries,
): WorkspaceListPage {
	const { text, shown, truncated } = list_slice(
		entries,
		list_entry_label,
		limit,
	);

	return { text, entries: shown, truncated };
}
