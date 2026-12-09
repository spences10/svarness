import ts from 'typescript6';
import type { DriftFinding } from './drift.ts';
import * as v from 'valibot';
import { line_of, markup_nodes, script_regions } from './source.ts';

/** Text at least this long, written in both apps, is reported. */
export const shared_text_length = 12;

/** The two apps that show the same features (docs/web.md). */
export const twin_apps = [
	'apps/terminal/src/',
	'apps/web/src/',
] as const;

export const shared_text_message = (text: string, other: string) =>
	`"${text}" is also written in ${other}. Text both apps show lives in packages/view/src/wording/ (re-exported by @svarness/view) so the two cannot drift; if the match is a coincidence, list it in shared_text_exempt with the reason.`;

export type TextPiece = { text: string; line: number };

/** Whitespace collapsed, so markup line breaks do not hide a copy. */
const normal = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * One word of letters, digits and `_ - . / @ :`: a name, key, route or
 * module, compared in code rather than shown (`strong_emphasis`,
 * `/api/context`). Text a person reads has a space or punctuation.
 */
const name_like = /^[\w@./:-]+$/;

/** A string in code that names a module or a type, not text. */
function is_specifier(node: ts.Node) {
	const parent = node.parent;

	if (
		ts.isImportDeclaration(parent) ||
		ts.isExportDeclaration(parent) ||
		ts.isExternalModuleReference(parent) ||
		ts.isLiteralTypeNode(parent)
	)
		return true;

	if (ts.isCallExpression(parent))
		return (
			parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
			(ts.isIdentifier(parent.expression) &&
				parent.expression.text === 'require')
		);

	return false;
}

function script_text(file: string, source: string): TextPiece[] {
	const found: TextPiece[] = [];

	for (const region of script_regions(file, source)) {
		const visit = (node: ts.Node) => {
			if (
				(ts.isStringLiteral(node) ||
					ts.isNoSubstitutionTemplateLiteral(node) ||
					ts.isTemplateHead(node) ||
					ts.isTemplateMiddle(node) ||
					ts.isTemplateTail(node)) &&
				!is_specifier(node)
			)
				found.push({
					text: node.text,
					line: line_of(source, region, node),
				});

			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return found;
}

/** Styling in markup: class and style attributes and directives. */
const styling = v.union([
	v.looseObject({
		type: v.literal('Attribute'),
		name: v.picklist(['class', 'style']),
	}),
	v.looseObject({
		type: v.picklist(['StyleDirective', 'ClassDirective']),
	}),
]);

/** The text one markup node writes, if any. */
const written = v.union([
	v.pipe(
		v.looseObject({ type: v.literal('Text'), data: v.string() }),
		v.transform((node) => node.data),
	),
	v.pipe(
		v.looseObject({ type: v.literal('Literal'), value: v.string() }),
		v.transform((node) => node.value),
	),
	v.pipe(
		v.looseObject({
			type: v.literal('TemplateElement'),
			value: v.object({ cooked: v.string() }),
		}),
		v.transform((node) => node.value.cooked),
	),
]);

/** Markup text, attribute values and strings in markup expressions. */
function markup_text(file: string, source: string): TextPiece[] {
	return markup_nodes(file, source, (node) =>
		v.is(styling, node),
	).flatMap(({ node, line }) => {
		const text = v.safeParse(written, node);

		return text.success ? [{ text: text.output, line }] : [];
	});
}

/**
 * The text a file writes that is long enough to compare: its string
 * literals, and for a component its markup text and attribute values.
 * Import specifiers, type-level strings and CSS are left out.
 */
export function text_pieces(
	file: string,
	source: string,
): TextPiece[] {
	const pieces = [
		...script_text(file, source),
		...(file.endsWith('.svelte') ? markup_text(file, source) : []),
	];

	return pieces.flatMap(({ text, line }) => {
		const clean = normal(text);

		return clean.length >= shared_text_length &&
			!name_like.test(clean)
			? [{ text: clean, line }]
			: [];
	});
}

/** Which of the twin apps a repository-relative path is in, if any. */
export const twin_app_of = (path: string) =>
	twin_apps.find((app) => path.startsWith(app));

/**
 * Text written in both apps: one finding for each file that writes it,
 * at its first place in that file. Exempt texts are left out.
 */
export function shared_text_findings(
	pieces: readonly (TextPiece & { file: string })[],
	exempt: ReadonlySet<string>,
): DriftFinding[] {
	const by_text = new Map<string, Map<string, number>>();

	for (const { file, text, line } of pieces) {
		if (exempt.has(text) || !twin_app_of(file)) continue;
		const files = by_text.get(text) ?? new Map<string, number>();

		if (!files.has(file)) files.set(file, line);
		by_text.set(text, files);
	}

	return [...by_text].flatMap(([text, files]) => {
		const apps = new Set([...files.keys()].map(twin_app_of));

		if (apps.size < 2) return [];

		return [...files].map(([file, line]) => ({
			check: 'shared_text' as const,
			key: text,
			file,
			line,
			message: shared_text_message(
				text,
				[...files.keys()]
					.filter((other) => other !== file)
					.join(', '),
			),
		}));
	});
}
