import { parse } from 'svelte/compiler';
import ts from 'typescript6';
import * as v from 'valibot';

const offsets = v.object({ start: v.number(), end: v.number() });

export type SourceImport = {
	asset?: boolean;
	specifier: string;
	line: number;
};

export type ScriptRegion = {
	start: number;
	parsed: ts.SourceFile;
	instance: boolean;
};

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

export function line_of(
	source: string,
	region: ScriptRegion,
	node: ts.Node,
) {
	const position = region.start + node.getStart(region.parsed);

	return source.slice(0, position).split('\n').length;
}

export function each_node(
	file: string,
	source: string,
	visit: (node: ts.Node, region: ScriptRegion) => void,
) {
	for (const region of script_regions(file, source)) {
		const walk = (node: ts.Node) => {
			visit(node, region);
			ts.forEachChild(node, walk);
		};

		walk(region.parsed);
	}
}

export function collect_imports(file: string, source: string) {
	const imports: SourceImport[] = [];

	for (const region of script_regions(file, source)) {
		const parsed = region.parsed;
		const directories = new Set(['import.meta.dirname', '__dirname']);

		function asset(node: ts.Node, specifier: string) {
			imports.push({
				asset: true,
				specifier,
				line: line_of(source, region, node),
			});
		}

		function visit(node: ts.Node) {
			let specifier: ts.Expression | undefined;

			if (
				ts.isImportDeclaration(node) ||
				ts.isExportDeclaration(node)
			) {
				specifier = node.moduleSpecifier;
			} else if (ts.isExternalModuleReference(node)) {
				specifier = node.expression;
			} else if (
				ts.isNewExpression(node) &&
				ts.isIdentifier(node.expression) &&
				node.expression.text === 'URL' &&
				node.arguments?.[1]?.getText(parsed) === 'import.meta.url'
			) {
				const path = node.arguments[0];

				if (ts.isStringLiteralLike(path)) asset(path, path.text);
			} else if (
				ts.isVariableDeclaration(node) &&
				node.initializer?.getText(parsed) === 'import.meta.dirname'
			) {
				directories.add(node.name.getText(parsed));
			} else if (
				ts.isCallExpression(node) &&
				['join', 'resolve', 'path.join', 'path.resolve'].includes(
					node.expression.getText(parsed),
				) &&
				directories.has(node.arguments[0]?.getText(parsed))
			) {
				const parts: string[] = [];

				for (const arg of node.arguments.slice(1)) {
					if (!ts.isStringLiteralLike(arg)) break;
					parts.push(arg.text);
				}

				if (parts.length) asset(node, './' + parts.join('/'));
			} else if (
				ts.isCallExpression(node) &&
				(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
					(ts.isIdentifier(node.expression) &&
						node.expression.text === 'require') ||
					(ts.isPropertyAccessExpression(node.expression) &&
						[
							'require.resolve',
							'import.meta.resolve',
							'import.meta.glob',
						].includes(node.expression.getText(parsed))))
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

const markup_node = v.looseObject({
	type: v.string(),
	start: v.optional(v.number()),
});

type MarkupNode = v.InferOutput<typeof markup_node>;

const children_of = (node: MarkupNode): MarkupNode[] =>
	Object.values(node)
		.flatMap((child) => (Array.isArray(child) ? child : [child]))
		.flatMap((child) => (v.is(markup_node, child) ? [child] : []));

export function markup_nodes(
	file: string,
	source: string,
): { node: MarkupNode; line: number }[] {
	const root = parse(source, { modern: true, filename: file });
	const found: { node: MarkupNode; line: number }[] = [];

	const visit = (node: MarkupNode, line: number) => {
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
