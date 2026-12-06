import { parse } from 'svelte/compiler';
import ts from 'typescript';
import * as v from 'valibot';

const offsets = v.object({ start: v.number(), end: v.number() });

export type SourceImport = {
	specifier: string;
	line: number;
};

export type ScriptRegion = {
	start: number;
	parsed: ts.SourceFile;
};

/**
 * The TypeScript in a file, parsed: the whole file, or for Svelte
 * components their module and instance scripts (markup is skipped).
 */
export function script_regions(
	file: string,
	source: string,
): ScriptRegion[] {
	let regions = [{ start: 0, end: source.length }];

	if (file.endsWith('.svelte')) {
		const root = parse(source, { modern: true, filename: file });
		regions = [root.module, root.instance].flatMap((script) => {
			if (!script) return [];
			// Svelte supplies offsets that ESTree's Program type omits.
			const content = v.safeParse(offsets, script.content);

			if (!content.success) {
				throw new Error(
					'Svelte script source offsets are unavailable.',
				);
			}

			return [content.output];
		});
	}

	return regions.map((region) => ({
		start: region.start,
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
