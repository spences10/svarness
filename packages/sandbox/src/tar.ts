// A tar archive of files and symlinks, built in memory from bytes the
// caller already read and checked, so nothing else from disk goes in.
// POSIX ustar, with a pax header for long or non-ASCII names.

export type TarEntry =
	| { path: string; mode: number; content: Uint8Array }
	| { path: string; link: string };

const block = 512;
const utf8_encoder = new TextEncoder();

function put(
	header: Uint8Array,
	offset: number,
	size: number,
	text: string,
) {
	header.set(utf8_encoder.encode(text).subarray(0, size), offset);
}

// A number as zero-padded octal, ending in NUL.
const octal = (value: number, size: number) =>
	value.toString(8).padStart(size - 1, '0');

function header_block(
	name: string,
	type: string,
	size: number,
	mode: number,
	link = '',
) {
	const header = new Uint8Array(block);

	put(header, 0, 100, name);
	put(header, 100, 8, octal(mode, 8));
	put(header, 108, 8, octal(0, 8));
	put(header, 116, 8, octal(0, 8));
	put(header, 124, 12, octal(size, 12));
	put(header, 136, 12, octal(Math.floor(Date.now() / 1000), 12));
	put(header, 148, 8, '        ');
	put(header, 156, 1, type);
	put(header, 157, 100, link);
	put(header, 257, 8, 'ustar\u000000');
	const sum = header.reduce((total, byte) => total + byte, 0);

	put(header, 148, 8, octal(sum, 7) + '\u0000');

	return header;
}

// Whether `text` fits a ustar field as it is.
const fits = (text: string) =>
	utf8_encoder.encode(text).length <= 100 &&
	/^[\x20-\x7e]*$/.test(text);

// A pax record: "<length> <key>=<value>\n", the length counting itself.
function pax_record(key: string, value: string) {
	const body = ` ${key}=${value}\n`;
	const bytes = utf8_encoder.encode(body).length;
	let length = bytes + String(bytes).length;

	if (String(length).length !== String(bytes).length)
		length = bytes + String(length).length;

	return `${length}${body}`;
}

function padded(content: Uint8Array) {
	const size = Math.ceil(content.length / block) * block;
	const out = new Uint8Array(size);

	out.set(content);

	return out;
}

export function tar_archive(entries: readonly TarEntry[]) {
	const parts: Uint8Array[] = [];

	for (const entry of entries) {
		const link = 'link' in entry ? entry.link : '';
		let pax = '';

		if (!fits(entry.path)) pax += pax_record('path', entry.path);

		if (!fits(link)) pax += pax_record('linkpath', link);

		if (pax) {
			const records = utf8_encoder.encode(pax);

			parts.push(
				header_block('pax', 'x', records.length, 0o644),
				padded(records),
			);
		}

		const name = fits(entry.path) ? entry.path : 'long-name';
		const short_link = fits(link) ? link : 'long-link';

		if ('link' in entry) {
			parts.push(header_block(name, '2', 0, 0o777, short_link));
			continue;
		}

		parts.push(
			header_block(name, '0', entry.content.length, entry.mode),
			padded(entry.content),
		);
	}

	parts.push(new Uint8Array(block * 2));
	const total = parts.reduce((sum, part) => sum + part.length, 0);
	const archive = new Uint8Array(total);
	let offset = 0;

	for (const part of parts) {
		archive.set(part, offset);
		offset += part.length;
	}

	return archive;
}
