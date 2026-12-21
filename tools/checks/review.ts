import { basename, dirname, join } from 'node:path';
import * as ts from 'typescript/ast';
import { createFileSystemLayer } from 'typescript/fs';
import {
	API,
	ModuleKind,
	ModuleResolutionKind,
	SymbolFlags,
	type Checker,
	type Symbol,
} from 'typescript/sync';
import { extension_package } from './files.ts';
import { line_of, tokens_of, type ScriptRegion } from './source.ts';

type Scripts = ReadonlyMap<string, ScriptRegion[]>;

function implementations(scripts: Scripts) {
	const bodies = new Map<
		string,
		{ file: string; location: string; declaration: ts.Node }[]
	>();

	for (const [file, regions] of scripts) {
		for (const region of regions) {
			function visit(node: ts.Node) {
				node.forEachChild(visit);

				if (
					!ts.isFunctionDeclaration(node) &&
					!ts.isMethodDeclaration(node) &&
					!ts.isArrowFunction(node) &&
					!ts.isFunctionExpression(node)
				)
					return;

				const declaration =
					ts.isVariableDeclaration(node.parent) ||
					ts.isPropertyAssignment(node.parent)
						? node.parent
						: node;

				const name = 'name' in declaration && declaration.name;

				if (
					!name ||
					!node.body ||
					(ts.isBlock(node.body) && !node.body.statements.length)
				)
					return;
				const key = JSON.stringify(tokens_of(node.body));
				const matches = bodies.get(key) ?? [];
				matches.push({
					file,
					declaration,
					location: `${file}:${line_of(region, name)} ${name.getText()}`,
				});
				bodies.set(key, matches);
			}

			visit(region.parsed);
		}
	}

	return [...bodies.values()].filter((matches) => matches.length > 1);
}

function value_imports(clause: ts.ImportClause) {
	const names: ts.Identifier[] = [];
	const { name, namedBindings } = clause;

	if (name) names.push(name);

	if (!namedBindings) return names;

	if (ts.isNamespaceImport(namedBindings))
		names.push(namedBindings.name);
	else
		for (const item of namedBindings.elements)
			if (!item.isTypeOnly) names.push(item.name);

	return names;
}

type Importer = { line: number; names: Set<string> };

// Resolve aliases and re-exports against the same sources used for boundary checks.
function project(api: API, scripts: Scripts) {
	const files = [...scripts.values()]
		.flat()
		.map(({ parsed }) => [parsed.fileName, parsed.text] as const);

	const snapshot = api.createSnapshot({
		fileSystem: createFileSystemLayer(files),
		createPrograms: [
			{
				rootFiles: files.map(([file]) => file),
				compilerOptions: {
					module: ModuleKind.ESNext,
					moduleResolution: ModuleResolutionKind.Bundler,
					allowJs: true,
					noLib: true,
					types: [],
				},
			},
		],
	});

	const [program] = snapshot.operation.createdPrograms;
	const owners = new Map<ts.SourceFile, string>();
	const sources = new Map<string, ScriptRegion[]>();

	// Symbol queries and declaration comparisons must use nodes from this program.
	for (const [file, regions] of scripts) {
		sources.set(
			file,
			regions.map(({ parsed, line }) => {
				const source = program.getSourceFile(parsed.fileName)!;
				owners.set(source, file);

				return { parsed: source, line };
			}),
		);
	}

	return { checker: program.getProject().checker, owners, sources };
}

function original(checker: Checker, symbol: Symbol | undefined) {
	if (!symbol) return;

	return symbol.flags & SymbolFlags.Alias
		? checker.getAliasedSymbol(symbol)
		: symbol;
}

// Resolve the actual bindings returned as HarnessApi helpers, including renamed imports.
function helper_properties(node: ts.Statement) {
	if (
		!ts.isFunctionDeclaration(node) ||
		!node.body ||
		!node.type ||
		!ts.isIndexedAccessTypeNode(node.type)
	)
		return [];
	const { objectType, indexType } = node.type;

	if (
		objectType.getText() !== 'HarnessApi' ||
		!ts.isLiteralTypeNode(indexType) ||
		!ts.isStringLiteral(indexType.literal) ||
		indexType.literal.text !== 'helpers'
	)
		return [];

	return node.body.statements.flatMap((statement) => {
		const value =
			ts.isReturnStatement(statement) && statement.expression;

		return value && ts.isObjectLiteralExpression(value)
			? [...value.properties]
			: [];
	});
}

function public_helpers({
	checker,
	owners,
}: ReturnType<typeof project>) {
	const helpers = new Map<ts.Node, string>();

	for (const [source, file] of owners) {
		if (extension_package(file)) continue;

		for (const prop of source.statements.flatMap(helper_properties)) {
			if (!('name' in prop)) continue;
			let binding: ts.Node | undefined = prop;

			if (ts.isShorthandPropertyAssignment(prop))
				binding = original(
					checker,
					checker.getShorthandAssignmentValueSymbol(prop),
				)?.valueDeclaration?.resolve();
			else if (
				ts.isPropertyAssignment(prop) &&
				ts.isIdentifier(prop.initializer)
			)
				binding = original(
					checker,
					checker.getSymbolAtLocation(prop.initializer),
				)?.valueDeclaration?.resolve();

			if (binding)
				helpers.set(binding, 'api.helpers.' + prop.name.getText());
		}
	}

	return helpers;
}

function consumers(
	scripts: Scripts,
	{ checker, owners }: ReturnType<typeof project>,
) {
	const uses = new Map<string, Map<string, Importer>>();

	function record(name: ts.Identifier, file: string, line: number) {
		const symbol = original(
			checker,
			checker.getSymbolAtLocation(name),
		);

		if (!symbol) return;
		const declaration = symbol.valueDeclaration?.resolve();

		if (!declaration) return;
		const source = declaration.getSourceFile();
		const owner = owners.get(source);

		if (!owner || file === owner) return;
		const imports = uses.get(owner) ?? new Map<string, Importer>();

		const importer = imports.get(file) ?? {
			line,
			names: new Set<string>(),
		};

		importer.names.add(
			ts.isSourceFile(declaration) ? '*' : symbol.name,
		);
		imports.set(file, importer);
		uses.set(owner, imports);
	}

	for (const [file, regions] of scripts) {
		for (const region of regions) {
			for (const node of region.parsed.statements) {
				if (
					!ts.isImportDeclaration(node) ||
					!node.importClause ||
					ts.isTypeOnlyImportDeclaration(node.importClause)
				)
					continue;
				const line = line_of(region, node);

				for (const name of value_imports(node.importClause))
					record(name, file, line);
			}
		}
	}

	return uses;
}

function families(scripts: Scripts) {
	const groups = new Map<string, string[]>();

	for (const file of scripts.keys()) {
		const stem = basename(file).split('.')[0];
		const prefix = stem.split('-')[0];

		if (
			!stem.includes('-') ||
			!prefix ||
			prefix === basename(dirname(file))
		)
			continue;
		const folder = join(dirname(file), prefix);
		const siblings = groups.get(folder) ?? [];
		siblings.push(file);
		groups.set(folder, siblings);
	}

	return groups;
}

// Exports imported together, even indirectly via another consumer, form a group.
function separate_consumers(imports: Map<string, Importer>) {
	const groups: Set<string>[] = [];

	for (const { names } of imports.values()) {
		if (names.has('*')) return false;
		let group = names;

		for (let i = groups.length - 1; i >= 0; i--) {
			if (group.isDisjointFrom(groups[i])) continue;
			group = group.union(groups[i]);
			groups.splice(i, 1);
		}

		groups.push(group);
	}

	return groups.length > 1;
}

export function review(
	scripts: Scripts,
	focus: ReadonlySet<string>,
	explicit = false,
) {
	const notes: string[] = [];
	const selected = [...focus].filter((file) => scripts.has(file));

	if (explicit)
		for (const file of focus)
			if (!scripts.has(file))
				notes.push(
					`${file}: outside the source review or not found.`,
				);

	if (!selected.length) return notes;
	const inspect = new Set<string>();
	using api = new API();
	const context = project(api, scripts);
	const helpers = public_helpers(context);

	for (const matches of implementations(context.sources)) {
		if (!matches.some((m) => focus.has(m.file))) continue;
		notes.push(
			`Identical bodies — check for one owner: ${matches.map((m) => m.location).join('; ')}`,
		);

		for (const { file, declaration } of matches) {
			if (focus.has(file)) inspect.add(file);
			const helper = helpers.get(declaration);

			if (
				helper &&
				matches.some((match) => extension_package(match.file))
			)
				notes.push(
					'Check the public helper before maintaining an extension copy: ' +
						helper,
				);
		}
	}

	for (const [folder, files] of families(scripts)) {
		if (files.length < 2 || !files.some((file) => focus.has(file)))
			continue;
		notes.push(
			`Related names — review whether these belong together in ${folder}/: ${files.map((file) => basename(file)).join(', ')}`,
		);

		for (const file of files) inspect.add(file);
	}

	const uses = consumers(context.sources, context);

	for (const file of selected) {
		const imports = uses.get(file);

		if (imports && separate_consumers(imports)) {
			notes.push(
				`${file}: consumers import separate groups of exports. Do they serve the same behaviour?`,
			);
			inspect.add(file);
		} else if (explicit) inspect.add(file);
	}

	for (const file of inspect) {
		const imports = uses.get(file);
		notes.push(
			`${file}: ${imports ? 'static value imports' : 'no resolved static value imports'}`,
		);

		if (imports)
			for (const [consumer, { line, names }] of imports)
				notes.push(
					`  ${consumer}:${line} imports ${[...names].join(', ')}`,
				);
	}

	return notes;
}
