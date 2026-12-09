import { parse } from 'svelte/compiler';
import ts from 'typescript6';
import * as v from 'valibot';

const offsets = v.object({ start: v.number(), end: v.number() });

export type SourceImport = {
	specifier: string;
	line: number;
};

export type ScriptRegion = {
	start: number;
	parsed: ts.SourceFile;
	/** A component's instance script runs once per instance. */
	instance: boolean;
};

/**
 * The TypeScript in a file, parsed: the whole file, or for Svelte
 * components their module and instance scripts (markup is skipped).
 */
export function script_regions(
	file: string,
	source: string,
): ScriptRegion[] {
	let regions = [{ start: 0, end: source.length, instance: false }];

	if (file.endsWith('.svelte')) {
		const root = parse(source, { modern: true, filename: file });
		regions = [root.module, root.instance].flatMap((script) => {
			if (!script) return [];
			const instance = script === root.instance;
			// Svelte supplies offsets that ESTree's Program type omits.
			const content = v.safeParse(offsets, script.content);

			if (!content.success) {
				throw new Error(
					'Svelte script source offsets are unavailable.',
				);
			}

			return [{ ...content.output, instance }];
		});
	}

	return regions.map((region) => ({
		start: region.start,
		instance: region.instance,
		parsed: ts.createSourceFile(
			file,
			source.slice(region.start, region.end),
			ts.ScriptTarget.Latest,
			true,
			file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
		),
	}));
}

/** 1-based line of an offset within one script region. */
export function line_of(
	source: string,
	region: ScriptRegion,
	node: ts.Node,
) {
	const position = region.start + node.getStart(region.parsed);

	return source.slice(0, position).split('\n').length;
}

export function collect_imports(file: string, source: string) {
	const imports: SourceImport[] = [];

	for (const region of script_regions(file, source)) {
		const parsed = region.parsed;

		function visit(node: ts.Node) {
			let specifier: ts.Expression | undefined;

			if (
				ts.isImportDeclaration(node) ||
				ts.isExportDeclaration(node)
			) {
				specifier = node.moduleSpecifier;
			} else if (
				ts.isCallExpression(node) &&
				(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
					(ts.isIdentifier(node.expression) &&
						node.expression.text === 'require'))
			) {
				specifier = node.arguments[0];
			} else if (
				ts.isImportTypeNode(node) &&
				ts.isLiteralTypeNode(node.argument)
			) {
				specifier = node.argument.literal;
			}

			if (specifier && ts.isStringLiteralLike(specifier)) {
				imports.push({
					specifier: specifier.text,
					line: line_of(source, region, specifier),
				});
			}

			ts.forEachChild(node, visit);
		}

		visit(parsed);
	}

	return imports;
}

/**
 * A node of a Svelte component's markup as svelte/compiler gives it:
 * an element, attribute, text or expression node, told apart by type.
 */
const markup_node = v.looseObject({
	type: v.string(),
	start: v.optional(v.number()),
});

export type MarkupNode = v.InferOutput<typeof markup_node>;

/** The nodes directly inside one, in its properties or their arrays. */
const children_of = (node: MarkupNode): MarkupNode[] =>
	Object.values(node)
		.flatMap((child) => (Array.isArray(child) ? child : [child]))
		.flatMap((child) => (v.is(markup_node, child) ? [child] : []));

/**
 * Every node of a component's markup with its 1-based line: elements,
 * attributes, text and the expressions inside them. Scripts and styles
 * are not markup. A node `skip` returns true for is left out, with
 * everything inside it.
 */
export function markup_nodes(
	file: string,
	source: string,
	skip: (node: MarkupNode) => boolean = () => false,
): { node: MarkupNode; line: number }[] {
	const root = parse(source, { modern: true, filename: file });
	const found: { node: MarkupNode; line: number }[] = [];

	const visit = (node: MarkupNode, line: number) => {
		if (skip(node)) return;

		const at =
			node.start === undefined
				? line
				: source.slice(0, node.start).split('\n').length;

		found.push({ node, line: at });

		for (const child of children_of(node)) visit(child, at);
	};

	for (const node of children_of(v.parse(markup_node, root.fragment)))
		visit(node, 1);

	return found;
}
