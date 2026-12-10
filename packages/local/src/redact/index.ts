// Finds likely secrets in text and replaces each with a marker: provider
// token formats, credential fields, authorization headers, credential
// URLs, private-key blocks and exact values the caller holds. A library:
// nothing in svarness calls it; an extension can. Ported from pi-redact
// (github.com/spences10/my-pi, packages/pi-redact).
import {
	find_authorization_spans,
	find_field_spans,
} from './fields.ts';
import { find_known_value_spans } from './known-values.ts';
import {
	find_pattern_spans,
	redaction_marker,
	type RedactionSpan,
} from './patterns.ts';
import { find_private_key_spans } from './private-key.ts';

export { known_value_forms } from './known-values.ts';

// Overlapping spans become one, so no part of a secret survives.
function merge_spans(
	spans: readonly RedactionSpan[],
): RedactionSpan[] {
	const sorted = [...spans].sort(
		(left, right) => left.start - right.start || right.end - left.end,
	);

	const merged: RedactionSpan[] = [];

	for (const span of sorted) {
		const previous = merged.at(-1);

		if (previous && span.start < previous.end)
			previous.end = Math.max(previous.end, span.end);
		else merged.push({ ...span });
	}

	return merged;
}

/** `text` with its secrets replaced, and how many were replaced. */
export type Redacted = { text: string; count: number };

/**
 * `text` with each likely secret replaced by `[REDACTED:<label>]`.
 * `known_values` are exact values to replace as well, such as stored
 * keys. Every match is found on the original text, then overlaps are
 * joined.
 */
export function redact_text(
	text: string,
	known_values: readonly string[] = [],
): Redacted {
	const spans = merge_spans([
		...find_known_value_spans(text, known_values),
		...find_private_key_spans(text),
		...find_field_spans(text),
		...find_authorization_spans(text),
		...find_pattern_spans(text),
	]);

	const parts: string[] = [];
	let start = 0;

	for (const span of spans) {
		parts.push(
			text.slice(start, span.start),
			redaction_marker(span.label),
		);
		start = span.end;
	}

	parts.push(text.slice(start));

	return { text: parts.join(''), count: spans.length };
}
