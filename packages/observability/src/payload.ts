// Masks likely secrets in a string. Supplied by the app, so this package
// does not depend on the tools that own the masking rules.
export type Redact = ((text: string) => string) & {
	// Read today's credentials once for a batch of strings.
	snapshot?: () => (text: string) => string;
};

// The most characters of a stored payload, redacted and serialized.
export const max_payload_chars = 32_000;

// The most characters of the error text kept in its own column.
export const max_error_chars = 2_000;

export type StoredJson =
	| string
	| number
	| boolean
	| null
	| StoredJson[]
	| { [key: string]: StoredJson };

// Small data svarness wrote itself: names, times, flags.
export type Meta = Readonly<
	Record<string, string | number | boolean | undefined>
>;

export function clip(text: string, max: number) {
	const keep = Math.max(0, max);

	return text.length <= keep
		? text
		: `${text.slice(0, keep)}\n[truncated ${text.length - keep} characters]`;
}

export function parse_stored(text: string): StoredJson | undefined {
	try {
		// SAFETY: the text is JSON, and JSON.parse returns only StoredJson values.
		return JSON.parse(text) as StoredJson;
	} catch {
		return undefined;
	}
}

// Arguments as JSON, redacted. The text is masked whole, so a pair like
// `"api_key": "..."` is caught by its key. The result is the parsed JSON when
// masking left it valid, otherwise the masked text.
export function redact_arguments(
	text: string,
	redact: Redact,
): StoredJson {
	const masked = redact(text);

	return parse_stored(masked) ?? masked;
}

export type StoredPayload = { json: string; truncated: boolean };

// The payload as stored: `meta` is small data svarness wrote itself;
// `args` (JSON text) and `text` come from the model and the tool, so they
// are redacted. Arguments are kept whole when they fit, and the text is cut
// to fit what is left, so a large output never costs the arguments.
export function stored_payload(
	meta: Meta,
	args: string | undefined,
	text: string | undefined,
	redact: Redact,
	cap = max_payload_chars,
): StoredPayload {
	let kept =
		args === undefined ? undefined : redact_arguments(args, redact);

	let truncated = false;
	const serialized = JSON.stringify(kept);

	if (serialized !== undefined && serialized.length > cap / 2) {
		kept = clip(serialized, Math.floor(cap / 2));
		truncated = true;
	}

	const masked = text === undefined ? undefined : redact(text);

	const build = (limit: number) => {
		const body =
			masked === undefined ? undefined : clip(masked, limit);

		return {
			body,
			json: JSON.stringify({
				...meta,
				...(kept !== undefined && { arguments: kept }),
				...(body !== undefined && { output: body }),
			}),
		};
	};

	let limit = masked?.length ?? 0;
	let built = build(limit);

	// JSON escaping can make the payload longer than its text.
	for (let i = 0; i < 4 && built.json.length > cap; i++) {
		limit = Math.min(limit, cap) - (built.json.length - cap) - 64;
		built = build(limit);
	}

	if (masked !== undefined && built.body !== masked) truncated = true;

	return { json: built.json, truncated };
}
