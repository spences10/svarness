// PEM private-key blocks: a BEGIN line followed by key body or an END
// line. A header alone is not a key. Ported from pi-redact.
import type { RedactionSpan } from './patterns.ts';

const pem_begin = /^-----BEGIN (?:[A-Z0-9-]+ )*PRIVATE KEY-----$/;
const pem_end = /^-----END (?:[A-Z0-9-]+ )*PRIVATE KEY-----/;
const pem_body = /^[A-Za-z0-9+/]{16,}={0,2}$/;
const pem_short_body = /^[A-Za-z0-9+/]+={0,2}$/;

const pem_metadata =
	/^(?:Proc-Type: 4,ENCRYPTED|DEK-Info: [A-Z0-9-]+,[A-Fa-f0-9]+)$/;

type LineKind =
	| 'header'
	| 'body'
	| 'short_body'
	| 'end'
	| 'metadata'
	| 'blank'
	| 'other';

function classify(line: string): LineKind {
	const trimmed = line.trim();
	// Only the last BEGIN on a line can precede the following body.
	const header_start = line.lastIndexOf('-----BEGIN ');

	if (
		header_start >= 0 &&
		pem_begin.test(line.slice(header_start).trimEnd())
	)
		return 'header';

	if (pem_end.test(trimmed)) return 'end';

	if (pem_body.test(trimmed)) return 'body';

	if (pem_short_body.test(trimmed)) return 'short_body';

	if (pem_metadata.test(trimmed)) return 'metadata';

	return trimmed ? 'other' : 'blank';
}

// The index past the block's last line, and whether it had body or END.
function block_end(lines: readonly string[], header: number) {
	let end = header + 1;
	let has_body = false;

	while (end < lines.length) {
		const next = lines[end].trim();
		const kind = classify(next);

		if (kind === 'end')
			return { end: end + 1, has_body, footer: true };

		const body =
			kind === 'body' ||
			(kind === 'short_body' &&
				((has_body && next.endsWith('=')) ||
					classify(lines[end + 1] ?? '') === 'end'));

		if (body) has_body = true;
		else if (kind !== 'blank' && kind !== 'metadata') break;
		end++;
	}

	return { end, has_body, footer: false };
}

export function find_private_key_spans(
	text: string,
): RedactionSpan[] {
	const lines = text.split('\n');
	const offsets: number[] = [];
	let offset = 0;

	for (const line of lines) {
		offsets.push(offset);
		offset += line.length + 1;
	}

	const spans: RedactionSpan[] = [];

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];

		if (classify(line) !== 'header') continue;
		let { end, has_body, footer } = block_end(lines, index);

		if (!has_body && !footer) continue;

		while (end > index + 1 && !lines[end - 1].trim()) end--;
		const last = lines[end - 1];
		let end_offset = offsets[end - 1] + last.length;

		if (footer) {
			const found = pem_end.exec(last.trim())![0];
			end_offset =
				offsets[end - 1] +
				last.length -
				last.trimStart().length +
				found.length;
		} else if (last.endsWith('\r')) end_offset--;

		spans.push({
			start: offsets[index] + line.lastIndexOf('-----BEGIN '),
			end: end_offset,
			label: 'Private Key',
		});
		index = end - 1;
	}

	return spans;
}
