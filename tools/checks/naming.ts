import ts from 'typescript6';
import { external_property_names } from './policy.ts';
import { line_of, script_regions } from './source.ts';

export type NamingIssue = { line: number; message: string };

const snake_case = /^\$?[a-z_][a-z0-9_]*$/;
const pascal_case = /^[A-Z][A-Za-z0-9]*$/;

const snake = (name: string) =>
	name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

const owned_module = (specifier: string) =>
	specifier.startsWith('.') ||
	specifier.startsWith('#lib') ||
	specifier.startsWith('@svarness/');

/** Whether a variable is declared with `declare`. */
function ambient(node: ts.VariableDeclaration) {
	const statement = node.parent.parent;

	return (
		ts.isVariableStatement(statement) &&
		(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Ambient) !==
			0
	);
}

type Report = (node: ts.Node, message: string) => void;

/** What each check needs to know about the file it is reading. */
type Context = { file: string; report: Report };

const framework_handler = (file: string, name: string) =>
	file.endsWith('/+server.ts') &&
	/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|fallback)$/.test(name);

// A component tag must start with a capital, so a Svelte component bound
// to a variable keeps its PascalCase name.
const component_binding = (file: string, name: string) =>
	file.endsWith('.svelte') && pascal_case.test(name);

function check_binding(name: ts.BindingName, context: Context) {
	if (ts.isIdentifier(name)) {
		if (
			!snake_case.test(name.text) &&
			!framework_handler(context.file, name.text) &&
			!component_binding(context.file, name.text)
		)
			context.report(
				name,
				`Application-owned variables and functions use snake_case (${name.text}). Preserve contract keys with an explicit local binding.`,
			);

		return;
	}

	for (const element of name.elements)
		if (ts.isBindingElement(element))
			check_binding(element.name, context);
}

// Owned type/class members; object-literal keys often feed library APIs.
function check_member(node: ts.Node, report: Report) {
	if (
		!(
			ts.isPropertySignature(node) ||
			ts.isMethodSignature(node) ||
			ts.isPropertyDeclaration(node) ||
			(ts.isMethodDeclaration(node) && ts.isClassLike(node.parent))
		) ||
		!(ts.isIdentifier(node.name) || ts.isPrivateIdentifier(node.name))
	)
		return;

	const name = node.name.text.replace(/^#/, '');

	if (!snake_case.test(name) && !external_property_names.has(name))
		report(
			node.name,
			`Application-owned property names use snake_case (${name}). Allowlist external contract keys in tools/checks/policy.ts.`,
		);
}

// Variables, parameters and named functions.
function check_declaration(node: ts.Node, context: Context) {
	// `declare const` names a global that something else defines, such
	// as a build-time constant.
	if (ts.isVariableDeclaration(node) && !ambient(node))
		check_binding(node.name, context);

	if (ts.isParameter(node)) check_binding(node.name, context);

	if (
		(ts.isFunctionDeclaration(node) ||
			ts.isFunctionExpression(node)) &&
		node.name
	)
		check_binding(node.name, context);

	if (
		(ts.isInterfaceDeclaration(node) ||
			ts.isTypeAliasDeclaration(node) ||
			ts.isClassDeclaration(node)) &&
		node.name &&
		!pascal_case.test(node.name.text)
	)
		context.report(
			node.name,
			`Interfaces, type aliases and classes use PascalCase (${node.name.text}).`,
		);
}

const third_party_alias = (
	name: ts.ModuleExportName,
	original: ts.ModuleExportName | undefined,
) =>
	original &&
	name.text !== original.text &&
	name.text === snake(original.text);

const third_party_alias_message = (name: ts.ModuleExportName) =>
	`Keep third-party export names unchanged; do not snake_case aliases for library APIs (${name.text}).`;

function check_import(node: ts.ImportDeclaration, context: Context) {
	if (!ts.isStringLiteral(node.moduleSpecifier)) return;
	const { file, report } = context;
	const owned = owned_module(node.moduleSpecifier.text);
	const imports = node.importClause?.namedBindings;

	for (const name of [
		node.importClause?.name,
		imports && ts.isNamespaceImport(imports)
			? imports.name
			: undefined,
	]) {
		if (
			name &&
			!snake_case.test(name.text) &&
			!pascal_case.test(name.text)
		)
			report(
				name,
				`Locally chosen default and namespace import names use snake_case (${name.text}).`,
			);
	}

	if (!imports || !ts.isNamedImports(imports)) return;

	for (const imported of imports.elements) {
		if (owned)
			for (const name of [imported.propertyName, imported.name]) {
				if (
					name &&
					!snake_case.test(name.text) &&
					!pascal_case.test(name.text) &&
					!framework_handler(file, name.text)
				)
					report(
						name,
						`Application-owned imports use their snake_case definitions (${name.text}).`,
					);
			}

		if (
			!owned &&
			third_party_alias(imported.name, imported.propertyName)
		)
			report(imported.name, third_party_alias_message(imported.name));
	}
}

function check_export(node: ts.ExportDeclaration, context: Context) {
	if (!node.exportClause || !ts.isNamedExports(node.exportClause))
		return;

	const { file, report } = context;

	const external =
		node.moduleSpecifier &&
		ts.isStringLiteral(node.moduleSpecifier) &&
		!owned_module(node.moduleSpecifier.text);

	for (const exported of node.exportClause.elements) {
		if (external) {
			if (third_party_alias(exported.name, exported.propertyName))
				report(
					exported.name,
					third_party_alias_message(exported.name),
				);
			continue;
		}

		for (const name of [exported.propertyName, exported.name]) {
			if (
				name &&
				!snake_case.test(name.text) &&
				!pascal_case.test(name.text) &&
				!framework_handler(file, name.text)
			)
				report(
					name,
					`Application-owned exports use snake_case, or PascalCase for types (${name.text}).`,
				);
		}
	}
}

function check_node(node: ts.Node, context: Context) {
	check_member(node, context.report);
	check_declaration(node, context);

	if (ts.isImportDeclaration(node)) check_import(node, context);

	if (ts.isExportDeclaration(node)) check_export(node, context);
}

/**
 * Application-owned names use snake_case; types, interfaces and classes
 * use PascalCase. Object-literal keys and third-party names are left
 * alone, since they often belong to a library's API.
 */
export function naming_issues(
	file: string,
	source: string,
): NamingIssue[] {
	const issues: NamingIssue[] = [];

	for (const region of script_regions(file, source)) {
		const context: Context = {
			file,
			report: (node, message) =>
				issues.push({ line: line_of(source, region, node), message }),
		};

		const visit = (node: ts.Node) => {
			check_node(node, context);
			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return issues;
}
