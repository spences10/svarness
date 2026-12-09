// Masks likely secrets in tool output before the model reads it: provider
// token formats, credential fields, authorization headers, credential
// URLs, private-key blocks and exact values svarness holds. A safety net,
// not a sandbox. Ported from pi-redact
// (github.com/spences10/my-pi, packages/pi-redact).
import { mask_marker, type SecretMask } from '@svarness/core';
import {
	find_authorization_spans,
	find_field_spans,
} from './fields.ts';
import { find_known_value_spans } from './known-values.ts';
import {
	find_pattern_spans,
	type RedactionSpan,
} from './patterns.ts';
import { find_private_key_spans } from './private-key.ts';

export { known_value_forms } from './known-values.ts';

export { is_redaction_marker } from './patterns.ts';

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

// Every match is found on the original text, then overlaps are joined.
export function redact_text(
	text: string,
	known_values: readonly string[] = [],
): ReturnType<SecretMask> {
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
			mask_marker(span.label),
		);
		start = span.end;
	}

	parts.push(text.slice(start));

	return { text: parts.join(''), count: spans.length };
}

export type SecretMaskOptions = {
	// Read at each tool result, so the setting applies to the next call.
	enabled: () => boolean;
	// Exact values to mask, read at each tool result: stored keys.
	known?: () => readonly string[];
};

// The mask the model applies to tool results, or undefined while off.
export function create_secret_mask({
	enabled,
	known = () => [],
}: SecretMaskOptions): () => SecretMask | undefined {
	return () => {
		if (!enabled()) return undefined;
		const values = known();

		return (text) => redact_text(text, values);
	};
}
