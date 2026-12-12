import { parse } from 'svelte/compiler';
import ts from 'typescript6';
import * as v from 'valibot';

const offsets = v.object({ start: v.number(), end: v.number() });

export type SourceImport = {
	specifier: string;
	line: number;
};

/** Parse once per inspected file. No tree survives into the next run. */
export function parse_source(file: string, text: string) {
	const root = file.endsWith('.svelte')
		? parse(text, { modern: true, filename: file })
		: undefined;

	const line = (at: number) => text.slice(0, at).split('\n').length;
	const imports: SourceImport[] = [];

	const script = (start: number, end: number, instance: boolean) => {
		const parsed = ts.createSourceFile(
			file,
			text.slice(start, end),
			ts.ScriptTarget.Latest,
			true,
			file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
		);

		const line_of = (node: ts.Node) =>
			line(start + node.getStart(parsed));

		const nodes: ts.Node[] = [];

		function visit(node: ts.Node) {
			nodes.push(node);
			const specifier = import_specifier(node);

			if (specifier && ts.isStringLiteralLike(specifier))
				imports.push({
					specifier: specifier.text,
					line: line_of(specifier),
				});

			ts.forEachChild(node, visit);
		}

		visit(parsed);

		return { parsed, nodes, line_of, instance };
	};

	const scripts = root
		? [root.module, root.instance].flatMap((block) => {
				if (!block) return [];
				// Svelte supplies offsets that ESTree's Program type omits.
				const content = v.safeParse(offsets, block.content);

				if (!content.success)
					throw new Error(
						'Svelte script source offsets are unavailable.',
					);

				return [
					script(
						content.output.start,
						content.output.end,
						block === root.instance,
					),
				];
			})
		: [script(0, text.length, false)];

	const markup = root
		? markup_nodes(v.parse(markup_node, root.fragment), line)
		: [];

	return { file, text, scripts, markup, imports };
}

export type ParsedSource = ReturnType<typeof parse_source>;

function import_specifier(node: ts.Node) {
	if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
		return node.moduleSpecifier;

	if (
		ts.isCallExpression(node) &&
		(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
			(ts.isIdentifier(node.expression) &&
				node.expression.text === 'require'))
	)
		return node.arguments[0];

	if (
		ts.isImportTypeNode(node) &&
		ts.isLiteralTypeNode(node.argument)
	)
		return node.argument.literal;
}

const markup_node = v.looseObject({
	type: v.string(),
	start: v.optional(v.number()),
});

export type MarkupNode = v.InferOutput<typeof markup_node>;

/** Markup and its expressions in parent-first order, without scripts or styles. */
function markup_nodes(
	fragment: MarkupNode,
	line: (at: number) => number,
) {
	const found: {
		node: MarkupNode;
		parent: MarkupNode;
		line: number;
	}[] = [];

	function visit(parent: MarkupNode, inherited: number) {
		for (const [key, value] of Object.entries(parent)) {
			if (key === 'metadata') continue;

			for (const node of Array.isArray(value) ? value : [value]) {
				if (!v.is(markup_node, node)) continue;

				const at =
					node.start === undefined ? inherited : line(node.start);

				found.push({ node, parent, line: at });
				visit(node, at);
			}
		}
	}

	visit(fragment, 1);

	return found;
}
