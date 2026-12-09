// Exact values svarness holds (stored keys), matched raw and in the
// encodings tool output tends to show them in. Ported from pi-redact.
import { Buffer } from 'node:buffer';
import {
	escape_regexp,
	marker_pattern,
	type RedactionSpan,
} from './patterns.ts';

// Shorter values would mask ordinary words.
export const min_known_length = 8;

// Raw, JSON-escaped, percent-encoded, base64 and base64url forms, longest
// first so a longer form wins over its prefix.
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

		try {
			const encoded = encodeURIComponent(value);
			forms.add(encoded);
			forms.add(
				encoded.replace(/%[A-F0-9]{2}/g, (part) =>
					part.toLowerCase(),
				),
			);
		} catch {
			// Lone surrogates have no URI encoding; raw and JSON forms still match.
		}
	}

	return [...forms].sort((left, right) => right.length - left.length);
}

// The value list as a key, and one pattern for all its forms.
type KnownForms = { key: string; pattern?: RegExp };

// The forms of the last value list, rebuilt only when it changes.
let cached: KnownForms = { key: '' };

function forms_pattern(values: readonly string[]) {
	const key = JSON.stringify(values);

	if (cached.key !== key) {
		const forms = known_value_forms(values);
		cached = {
			key,
			pattern: forms.length
				? new RegExp(forms.map(escape_regexp).join('|'), 'g')
				: undefined,
		};
	}

	return cached.pattern;
}

export function find_known_value_spans(
	text: string,
	values: readonly string[],
): RedactionSpan[] {
	const pattern = forms_pattern(values);

	if (!pattern) return [];
	pattern.lastIndex = 0;

	const markers = [...text.matchAll(marker_pattern)].map((match) => ({
		start: match.index,
		end: match.index + match[0].length,
	}));

	const spans: RedactionSpan[] = [];
	let marker_index = 0;

	for (
		let match = pattern.exec(text);
		match;
		match = pattern.exec(text)
	) {
		const start = match.index;
		const end = start + match[0].length;
		// Include overlapping matches, not only disjoint ones.
		pattern.lastIndex = start + 1;

		while (
			marker_index < markers.length &&
			markers[marker_index].end <= start
		)
			marker_index++;
		const first = markers[marker_index];

		// Inside a marker already produced: nothing to mask.
		if (first && first.start <= start && end <= first.end) continue;
		const span = { start, end, label: 'Known Secret' };

		// A match crossing a marker consumes it, so a second pass is stable.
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
