// Credential fields in JSON, env files, config and log lines, and
// authorization headers. The field name and quotes stay; only the value
// is masked. Code that names a value (`token = lexemes[i]`) is left
// alone. Ported from pi-redact.
import { is_placeholder, type RedactionSpan } from './patterns.ts';

const sensitive_name =
	/(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)$/i;

const is_kagi_key = (name: string, value: string) =>
	/^kagi_api_key$/i.test(name) &&
	/^[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{40,}$/.test(value);

// Member access, indexing or a call: code, not a literal.
const expression =
	/^[A-Za-z_$][\w$]*(?:(?:\.[A-Za-z_$][\w$]*)|(?:\[[^\]]*\])|(?:\([^)]*\)))+(?:;)?$/;

// A type annotation after a colon.
const type_name =
	/^(?:(?:string|number|boolean|unknown|undefined|never|any|Record<.*>|Promise<.*>)(?:\[\])?;?|[A-Z][\w$]*(?:\[\])?;)$/;

function is_literal_value(
	name: string,
	value: string,
	separator: string,
): boolean {
	if (/^["'`{]/.test(value) || /^\[["']/.test(value)) return false;

	if (is_placeholder(value)) return false;

	if (!is_kagi_key(name, value) && expression.test(value))
		return false;

	return !(separator.includes(':') && type_name.test(value));
}

function field_span(
	name: string,
	value: string,
	start: number,
): RedactionSpan | undefined {
	if (
		!sensitive_name.test(name) ||
		value.length < 8 ||
		is_placeholder(value)
	)
		return undefined;
	let label = 'Generic Password Field';

	if (/^(?:aws_)?secret_access_key$|^SecretAccessKey$/i.test(name))
		label = 'AWS Secret Key';

	if (is_kagi_key(name, value)) label = 'Kagi API Key';

	return { start, end: start + value.length, label };
}

// A quoted value cannot cross a physical line, even with a backslash.
const quoted =
	/(^[ \t]*(?:export[ \t]+)?|[{,][ \t]*)(["']?)([A-Za-z_][A-Za-z0-9_-]*)\2([ \t]*[:=][ \t]*)("(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*')/gm;

// Unquoted values must be standalone config assignments, not expressions
// after `const`, function parameters, object schemas or prose.
const unquoted =
	/^([ \t]*(?:export[ \t]+)?)([A-Za-z_][A-Za-z0-9_-]*)([ \t]*[:=][ \t]*)([^\r\n]+)$/gm;

const leading_marker = /^\[REDACTED:[^[\]\r\n]+\]/;

function quoted_spans(text: string, spans: RedactionSpan[]) {
	for (const match of text.matchAll(quoted)) {
		const value = match[5];

		const span = field_span(
			match[3],
			value.slice(1, -1),
			match.index + match[0].length - value.length + 1,
		);

		if (span) spans.push(span);
	}
}

function unquoted_spans(text: string, spans: RedactionSpan[]) {
	for (const match of text.matchAll(unquoted)) {
		const [, prefix, name, separator, remainder] = match;
		const marker = leading_marker.exec(remainder)?.[0] ?? '';

		const tail =
			/^\S*/.exec(remainder.slice(marker.length))?.[0] ?? '';

		const value = marker + tail;

		// Only a trailing comment may follow the value.
		if (!/^(?:[ \t]+#.*|[ \t]*)$/.test(remainder.slice(value.length)))
			continue;

		if (!is_literal_value(name, value, separator)) continue;

		const span = field_span(
			name,
			value,
			match.index + prefix.length + name.length + separator.length,
		);

		if (span) spans.push(span);
	}
}

const code_line =
	/^[ \t]*(?:(?:export|declare)[ \t]+)*(?:const|let|var|function|class|interface|type|import|return)\b|^[ \t]*[A-Za-z_$][\w$.]*[ \t]*\(/;

const inline_assignment =
	/(^|[ \t])([A-Za-z_][A-Za-z0-9_-]*)([ \t]*=[ \t]*)/g;

const quoted_literal =
	/^("(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*')/;

// key=value after a log prefix: `Error: worker exited: password=...`.
function inline_spans(text: string, spans: RedactionSpan[]) {
	let line_start = 0;

	for (const line of text.split('\n')) {
		const at = line_start;
		line_start += line.length + 1;

		if (code_line.test(line)) continue;
		const content_start = line.length - line.trimStart().length;

		for (const match of line.matchAll(inline_assignment)) {
			const [, prefix, name] = match;

			if (
				match.index + prefix.length <= content_start ||
				!sensitive_name.test(name)
			)
				continue;
			const start = match.index + match[0].length;
			const remainder = line.slice(start);
			const literal = quoted_literal.exec(remainder)?.[0];

			if (literal !== undefined) {
				const span = field_span(
					name,
					literal.slice(1, -1),
					at + start + 1,
				);

				if (span) spans.push(span);
				continue;
			}

			const marker = leading_marker.exec(remainder)?.[0] ?? '';

			const tail =
				/^(?:\\[^\r\n]|[^\s"'\\])*/.exec(
					remainder.slice(marker.length),
				)?.[0] ?? '';

			const value = marker + tail;

			const span =
				is_literal_value(name, value, '=') &&
				field_span(name, value, at + start);

			if (span) spans.push(span);
		}
	}
}

export function find_field_spans(text: string): RedactionSpan[] {
	const spans: RedactionSpan[] = [];
	quoted_spans(text, spans);
	unquoted_spans(text, spans);
	inline_spans(text, spans);

	return spans;
}

const authorization =
	/\b((?:Proxy-)?Authorization["']?[ \t]*:[ \t]*["']?)(Basic|Bearer|Token|ApiKey)([ \t]+)((?:\[REDACTED:[^[\]\r\n]+\]|\\[^\r\n]|[^\s"'`\\])+)/gi;

// The credential after `Authorization: <scheme>`; the scheme stays.
export function find_authorization_spans(
	text: string,
): RedactionSpan[] {
	const spans: RedactionSpan[] = [];

	for (const match of text.matchAll(authorization)) {
		const [, prefix, scheme, spacing, value] = match;

		if (is_placeholder(value)) continue;

		const start =
			match.index + prefix.length + scheme.length + spacing.length;

		spans.push({
			start,
			end: start + value.length,
			label:
				scheme.toLowerCase() === 'bearer'
					? 'Bearer Token'
					: 'Authorization Credential',
		});
	}

	return spans;
}
