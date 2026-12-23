import { Buffer } from 'node:buffer';
import { marker_pattern, type RedactionSpan } from './patterns.ts';

export const min_known_length = 8;

// Text before a value shifts its base64 by 0, 1 or 2 bytes. Keep only the
// characters that depend on nothing but the value.
function embedded_base64(value: string) {
	return [0, 1, 2].map((shift) => {
		const bytes = Buffer.concat([
			Buffer.alloc(shift),
			Buffer.from(value),
		]);

		return bytes
			.toString('base64')
			.slice(
				Math.ceil((shift * 8) / 6),
				Math.floor((bytes.length * 8) / 6),
			);
	});
}

export function known_value_forms(
	values: readonly string[],
): string[] {
	const forms = new Set<string>();

	for (const value of values) {
		if (value.length < min_known_length) continue;
		forms.add(value);
		forms.add(JSON.stringify(value).slice(1, -1));
		forms.add(Buffer.from(value).toString('base64'));
		forms.add(Buffer.from(value).toString('base64url'));

		for (const form of embedded_base64(value)) {
			forms.add(form);
			forms.add(form.replaceAll('+', '-').replaceAll('/', '_'));
		}

		const hex = Buffer.from(value).toString('hex');
		forms.add(hex);
		forms.add(hex.toUpperCase());

		try {
			const encoded = encodeURIComponent(value);
			forms.add(encoded);
			forms.add(
				encoded.replace(/%[A-F0-9]{2}/g, (part) =>
					part.toLowerCase(),
				),
			);
		} catch {}
	}

	return [...forms].sort((left, right) => right.length - left.length);
}

type KnownForms = { key: string; forms: string[]; pattern?: RegExp };

let cached: KnownForms = { key: '', forms: [] };

function known_forms(values: readonly string[]) {
	const key = JSON.stringify(values);

	if (cached.key !== key) {
		const forms = known_value_forms(values);
		cached = { key, forms };

		if (forms.length) {
			try {
				cached.pattern = new RegExp(
					forms.map((value) => RegExp.escape(value)).join('|'),
					'g',
				);
			} catch {
				// A size error can contain every credential in the pattern.
			}
		}
	}

	return cached;
}

function* known_matches(text: string, known: KnownForms) {
	const { pattern, forms } = known;
	let offset = 0;

	if (pattern) {
		pattern.lastIndex = 0;

		try {
			for (
				let match = pattern.exec(text);
				match;
				match = pattern.exec(text)
			) {
				offset = match.index + 1;
				pattern.lastIndex = offset;
				yield [match.index, match.index + match[0].length];
			}

			return;
		} catch {
			// Engines may defer compilation until the first match.
			known.pattern = undefined;
		}
	}

	// Like the pattern, keep the longest match at each start, including overlaps.
	const ends = new Map<number, number>();

	for (const form of forms)
		for (
			let start = text.indexOf(form, offset);
			start !== -1;
			start = text.indexOf(form, start + 1)
		)
			if (!ends.has(start)) ends.set(start, start + form.length);

	yield* [...ends].sort(([left], [right]) => left - right);
}

export function find_known_value_spans(
	text: string,
	values: readonly string[],
): RedactionSpan[] {
	const known = known_forms(values);

	if (!known.forms.length) return [];

	const markers = [...text.matchAll(marker_pattern)].map((match) => ({
		start: match.index,
		end: match.index + match[0].length,
	}));

	const spans: RedactionSpan[] = [];
	let marker_index = 0;

	for (const [start, end] of known_matches(text, known)) {
		while (
			marker_index < markers.length &&
			markers[marker_index].end <= start
		)
			marker_index++;
		const first = markers[marker_index];

		if (first && first.start <= start && end <= first.end) continue;
		const span = { start, end, label: 'Known Secret' };

		for (
			let index = marker_index;
			index < markers.length && markers[index].start < end;
			index++
		) {
			span.start = Math.min(span.start, markers[index].start);
			span.end = Math.max(span.end, markers[index].end);
		}

		spans.push(span);
	}

	return spans;
}
