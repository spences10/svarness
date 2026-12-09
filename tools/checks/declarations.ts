import ts from 'typescript6';
import type { DriftFinding } from './drift.ts';
import { line_of, script_regions } from './source.ts';

export type Declared = {
	name: string;
	line: number;
	exported: boolean;
};

export const declaration_message = (name: string, others: string) =>
	`${name} is also declared in ${others}. Keep one in the package that owns it and import it; if they are different things, rename one, or list the name in declaration_exempt with the reason.`;

function declared_names(statement: ts.Statement): ts.Node[] {
	if (
		ts.isFunctionDeclaration(statement) ||
		ts.isClassDeclaration(statement) ||
		ts.isInterfaceDeclaration(statement) ||
		ts.isTypeAliasDeclaration(statement) ||
		ts.isEnumDeclaration(statement)
	)
		return statement.name ? [statement.name] : [];

	if (ts.isVariableStatement(statement))
		return statement.declarationList.declarations.flatMap((d) =>
			ts.isIdentifier(d.name) ? [d.name] : [],
		);

	return [];
}

/** SvelteKit route files, whose exports the framework names (`load`). */
const sveltekit_route = /(^|\/)\+[^/]*$/;

/**
 * Eval case fixtures: files a model edits during an eval, not project
 * code. Their names are chosen for the task and collide as the repo grows.
 */
const eval_fixture = /^packages\/eval\/cases\/.+\/fixture\//;

/**
 * The names a module declares at its top level: functions, classes,
 * types, interfaces, enums and variables, exported or not. Re-exports
 * declare nothing. In a component only `<script module>` is a module;
 * its instance script belongs to each instance.
 */
export function top_level_names(
	file: string,
	source: string,
): Declared[] {
	if (
		file.endsWith('.d.ts') ||
		sveltekit_route.test(file) ||
		eval_fixture.test(file)
	)
		return [];

	const modules = script_regions(file, source).filter(
		(region) => !region.instance,
	);

	return modules.flatMap((region) =>
		region.parsed.statements.flatMap((statement) => {
			const exported =
				ts.canHaveModifiers(statement) &&
				(ts
					.getModifiers(statement)
					?.some(
						(modifier) =>
							modifier.kind === ts.SyntaxKind.ExportKeyword,
					) ??
					false);

			return declared_names(statement).map((name) => ({
				name: name.getText(region.parsed),
				line: line_of(source, region, name),
				exported,
			}));
		}),
	);
}

type Place = { file: string; line: number };

/**
 * Names declared in more than one package or app, or exported from more
 * than one file: one finding for each package's first declaration and
 * each exporting file. A name is left out while every file declaring
 * it is listed for it in `exempt`; a copy anywhere else is reported.
 */
export function declaration_findings(
	declared: readonly (Declared & { file: string; owner: string })[],
	exempt: ReadonlyMap<string, ReadonlySet<string>>,
): DriftFinding[] {
	const by_name = new Map<
		string,
		{ owners: Map<string, Place>; exports: Map<string, Place> }
	>();

	for (const { name, file, line, owner, exported } of declared) {
		const found = by_name.get(name) ?? {
			owners: new Map<string, Place>(),
			exports: new Map<string, Place>(),
		};

		if (!found.owners.has(owner))
			found.owners.set(owner, { file, line });

		if (exported && !found.exports.has(file))
			found.exports.set(file, { file, line });
		by_name.set(name, found);
	}

	return [...by_name].flatMap(([name, { owners, exports }]) => {
		if (owners.size < 2 && exports.size < 2) return [];

		// A name shared by several exports is not blamed on the one
		// package's own private copy, and the reverse.
		const blamed = [
			...(owners.size > 1 ? owners.values() : []),
			...(exports.size > 1 ? exports.values() : []),
		];

		const places = new Map(
			blamed.map((place) => [place.file, place]),
		);

		const allowed = exempt.get(name);

		if (
			allowed &&
			[...places.keys()].every((file) => allowed.has(file))
		)
			return [];

		return [...places.values()].map(({ file, line }) => ({
			check: 'declarations' as const,
			key: name,
			file,
			line,
			message: declaration_message(
				name,
				[...places.keys()]
					.filter((other) => other !== file)
					.join(', '),
			),
		}));
	});
}
