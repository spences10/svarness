import { fileURLToPath } from 'node:url';
import type {
	Diagnostic,
	DocumentSymbol,
	Hover,
	Location,
} from './protocol.ts';

export const severity_names = [
	'error',
	'warning',
	'info',
	'hint',
] as const;

/** The name both the text and the structured data use for a severity. */
export const severity_name = (severity?: number) =>
	severity_names[(severity ?? 3) - 1] ?? 'info';

const symbol_kinds = new Map([
	[2, 'module'],
	[3, 'namespace'],
	[5, 'class'],
	[6, 'method'],
	[7, 'property'],
	[8, 'field'],
	[9, 'constructor'],
	[10, 'enum'],
	[11, 'interface'],
	[12, 'function'],
	[13, 'variable'],
	[14, 'constant'],
	[23, 'struct'],
]);

export const format_diagnostics = (
	file: string,
	diagnostics: readonly Diagnostic[],
) =>
	diagnostics.length === 0
		? `${file}: no diagnostics`
		: [
				`${file}: ${diagnostics.length} diagnostic(s)`,
				...diagnostics.map((d) => {
					const at = `${d.range.start.line + 1}:${d.range.start.character + 1}`;

					const severity = severity_name(d.severity);

					const source = d.source ? ` [${d.source}]` : '';
					const code = d.code == null ? '' : ` (${d.code})`;

					return `  ${at} ${severity}${source}${code}: ${d.message}`;
				}),
			].join('\n');

export const format_incomplete = (file: string, wait_ms: number) =>
	`${file}: validation incomplete; the language server sent no diagnostics within ${wait_ms}ms. This is not a clean result. Retry with a larger wait_ms or use another check.`;

export function format_hover(hover: Hover | null) {
	if (!hover) return 'No hover info.';

	const parts = Array.isArray(hover.contents)
		? hover.contents
		: [hover.contents];

	return parts.join('\n\n').trim() || 'No hover info.';
}

function path_of(uri: string) {
	try {
		return uri.startsWith('file:') ? fileURLToPath(uri) : uri;
	} catch {
		return uri;
	}
}

export const format_locations = (
	locations: readonly Location[],
	none: string,
) =>
	locations.length === 0
		? none
		: locations
				.map(
					({ uri, range }) =>
						`${path_of(uri)}:${range.start.line + 1}:${range.start.character + 1}`,
				)
				.join('\n');

const kind_label = (kind: number) =>
	symbol_kinds.get(kind) ?? 'symbol';

function symbol_lines(
	symbols: readonly DocumentSymbol[],
	depth: number,
): string[] {
	return symbols.flatMap((symbol) => [
		`${'  '.repeat(depth)}${kind_label(symbol.kind)} ${symbol.name}${symbol.detail ? ` - ${symbol.detail}` : ''} @ ${symbol.range.start.line + 1}:${symbol.range.start.character + 1}`,
		...symbol_lines(symbol.children ?? [], depth + 1),
	]);
}

export const format_symbols = (
	file: string,
	symbols: readonly DocumentSymbol[],
) =>
	symbols.length === 0
		? `${file}: no symbols`
		: [
				`${file}: ${symbols.length} top-level symbol(s)`,
				...symbol_lines(symbols, 1),
			].join('\n');
