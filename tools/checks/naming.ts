import ts from 'typescript';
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

	const framework_handler = (name: string) =>
		file.endsWith('/+server.ts') &&
		/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|fallback)$/.test(name);

	// A component tag must start with a capital, so a Svelte component
	// bound to a variable keeps its PascalCase name.
	const component_binding = (name: string) =>
		file.endsWith('.svelte') && pascal_case.test(name);

	for (const region of script_regions(file, source)) {
		const report = (node: ts.Node, message: string) =>
			issues.push({ line: line_of(source, region, node), message });

		const binding = (name: ts.BindingName) => {
			if (ts.isIdentifier(name)) {
				if (
					!snake_case.test(name.text) &&
					!framework_handler(name.text) &&
					!component_binding(name.text)
				)
					report(
						name,
						`Application-owned variables and functions use snake_case (${name.text}). Preserve contract keys with an explicit local binding.`,
					);
			} else {
				for (const element of name.elements)
					if (ts.isBindingElement(element)) binding(element.name);
			}
		};

		const visit = (node: ts.Node) => {
			// Owned type/class members; object-literal keys often feed
			// library APIs.
			if (
				(ts.isPropertySignature(node) ||
					ts.isMethodSignature(node) ||
					ts.isPropertyDeclaration(node) ||
					(ts.isMethodDeclaration(node) &&
						ts.isClassLike(node.parent))) &&
				(ts.isIdentifier(node.name) ||
					ts.isPrivateIdentifier(node.name))
			) {
				const name = node.name.text.replace(/^#/, '');

				if (
					!snake_case.test(name) &&
					!external_property_names.has(name)
				)
					report(
						node.name,
						`Application-owned property names use snake_case (${name}). Allowlist external contract keys in tools/checks/policy.ts.`,
					);
			}

			// `declare const` names a global that something else defines,
			// such as a build-time constant.
			if (ts.isVariableDeclaration(node) && !ambient(node))
				binding(node.name);

			if (ts.isParameter(node)) binding(node.name);

			if (
				(ts.isFunctionDeclaration(node) ||
					ts.isFunctionExpression(node)) &&
				node.name
			)
				binding(node.name);

			if (
				(ts.isInterfaceDeclaration(node) ||
					ts.isTypeAliasDeclaration(node) ||
					ts.isClassDeclaration(node)) &&
				node.name &&
				!pascal_case.test(node.name.text)
			)
				report(
					node.name,
					`Interfaces, type aliases and classes use PascalCase (${node.name.text}).`,
				);

			if (
				ts.isImportDeclaration(node) &&
				ts.isStringLiteral(node.moduleSpecifier)
			) {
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

				if (imports && ts.isNamedImports(imports))
					for (const imported of imports.elements) {
						if (owned)
							for (const name of [
								imported.propertyName,
								imported.name,
							]) {
								if (
									name &&
									!snake_case.test(name.text) &&
									!pascal_case.test(name.text) &&
									!framework_handler(name.text)
								)
									report(
										name,
										`Application-owned imports use their snake_case definitions (${name.text}).`,
									);
							}

						if (
							!owned &&
							imported.propertyName &&
							imported.name.text !== imported.propertyName.text &&
							imported.name.text === snake(imported.propertyName.text)
						)
							report(
								imported.name,
								`Keep third-party export names unchanged; do not snake_case aliases for library APIs (${imported.name.text}).`,
							);
					}
			}

			if (
				ts.isExportDeclaration(node) &&
				node.exportClause &&
				ts.isNamedExports(node.exportClause)
			) {
				const external =
					node.moduleSpecifier &&
					ts.isStringLiteral(node.moduleSpecifier) &&
					!owned_module(node.moduleSpecifier.text);

				for (const exported of node.exportClause.elements) {
					if (external) {
						if (
							exported.propertyName &&
							exported.name.text !== exported.propertyName.text &&
							exported.name.text === snake(exported.propertyName.text)
						)
							report(
								exported.name,
								`Keep third-party export names unchanged; do not snake_case aliases for library APIs (${exported.name.text}).`,
							);
						continue;
					}

					for (const name of [exported.propertyName, exported.name]) {
						if (
							name &&
							!snake_case.test(name.text) &&
							!pascal_case.test(name.text) &&
							!framework_handler(name.text)
						)
							report(
								name,
								`Application-owned exports use snake_case, or PascalCase for types (${name.text}).`,
							);
					}
				}
			}

			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return issues;
}
