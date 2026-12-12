// A write must round-trip through a snapshot for compare-and-swap and undo.
export const write_bytes = 262_144;

export function has_control(
	text: string,
	allow_text_whitespace = false,
) {
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);

		if (code >= 32 && code !== 127) continue;

		// Text files can contain tabs, LF, form feed, and CR; paths cannot.
		if (
			allow_text_whitespace &&
			(code === 9 || code === 10 || code === 12 || code === 13)
		)
			continue;

		return true;
	}

	return false;
}

const binary_error = 'Expected UTF-8 text, not binary data.';

// Reads and snapshots have different byte limits but accept the same text.
export function utf8_text(content: Uint8Array) {
	let text: string;

	try {
		text = new TextDecoder('utf-8', {
			fatal: true,
			ignoreBOM: true,
		}).decode(content);
	} catch {
		throw new Error(binary_error);
	}

	if (has_control(text, true)) throw new Error(binary_error);

	return text;
}

export function write_text_error(text: string) {
	if (Buffer.byteLength(text) > write_bytes)
		return `Size limit is ${write_bytes} bytes.`;

	// Encoding a lone surrogate would silently replace it with U+FFFD.
	if (!text.isWellFormed() || has_control(text, true))
		return binary_error;
}
