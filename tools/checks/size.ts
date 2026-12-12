import ts from 'typescript6';
import { is_test_file } from './files.ts';
import { size_exempt, size_limits } from './policy.ts';
import { line_of, script_regions } from './source.ts';

/** A file, function or top-level block longer than its limit. */
export type Oversized = {
	/** The file's path, or `path#name` for a function or block. */
	key: string;
	file: string;
	line: number;
	lines: number;
	limit: number;
	/** How messages name it: "File", or the function's name. */
	label: string;
};

export type SizeIssue = {
	file: string;
	line: number;
	message: string;
};

/** Recorded sizes of what was already too long, by `Oversized.key`. */
export type SizeBaseline = Readonly<Record<string, number>>;

export const size_advice = {
	file: 'Split it by responsibility into sibling files or a folder.',
	block:
		'Extract named functions, and move pure logic to its own file with a test.',
	lower: 'Run `pnpm run check:sizes:lower` to record it.',
};

function name_text(name: ts.Node | undefined) {
	if (!name) return undefined;

	return ts.isIdentifier(name) ||
		ts.isStringLiteralLike(name) ||
		ts.isPrivateIdentifier(name)
		? name.text
		: undefined;
}

/** What an anonymous function is handed to: `transaction callback`. */
function callback_name(call: ts.CallExpression) {
	const callee = call.expression;

	if (ts.isIdentifier(callee)) return `${callee.text} callback`;

	if (ts.isPropertyAccessExpression(callee))
		return `${callee.name.text} callback`;

	return 'callback';
}

function function_name(node: ts.SignatureDeclaration) {
	if (ts.isConstructorDeclaration(node)) return 'constructor';
	const own = name_text(node.name);

	if (own) return own;
	const parent = node.parent;

	if (
		ts.isVariableDeclaration(parent) ||
		ts.isPropertyAssignment(parent) ||
		ts.isPropertyDeclaration(parent)
	)
		return name_text(parent.name) ?? 'function';

	if (ts.isCallExpression(parent)) return callback_name(parent);

	return 'function';
}

function is_function(node: ts.Node): node is ts.SignatureDeclaration {
	return (
		ts.isFunctionDeclaration(node) ||
		ts.isFunctionExpression(node) ||
		ts.isArrowFunction(node) ||
		ts.isMethodDeclaration(node) ||
		ts.isConstructorDeclaration(node) ||
		ts.isAccessor(node)
	);
}

const block_names = new Map<ts.SyntaxKind, string>([
	[ts.SyntaxKind.TryStatement, 'top-level try'],
	[ts.SyntaxKind.IfStatement, 'top-level if'],
	[ts.SyntaxKind.ForStatement, 'top-level loop'],
	[ts.SyntaxKind.ForOfStatement, 'top-level loop'],
	[ts.SyntaxKind.ForInStatement, 'top-level loop'],
	[ts.SyntaxKind.WhileStatement, 'top-level loop'],
	[ts.SyntaxKind.DoStatement, 'top-level loop'],
	[ts.SyntaxKind.Block, 'top-level block'],
]);

/** Lines in a file, as `wc -l` counts a file that ends in a newline. */
export function line_count(source: string) {
	if (source === '') return 0;

	return source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
}

/**
 * Everything in one file that is over its limit: the file itself, and
 * each function or top-level statement block. A function inside a
 * long function is measured too, under `outer.inner`. Test files are
 * not measured; `size_exempt` files are measured for functions only.
 */
export function oversized(path: string, source: string): Oversized[] {
	if (is_test_file(path)) return [];
	const found = new Map<string, Oversized>();

	const add = (name: string, line: number, lines: number) => {
		if (lines <= size_limits.block_lines) return;
		const key = `${path}#${name}`;
		const known = found.get(key);

		// Two functions with one name share a budget: the longer one.
		if (known && known.lines >= lines) return;

		found.set(key, {
			key,
			file: path,
			line,
			lines,
			limit: size_limits.block_lines,
			label: name,
		});
	};

	for (const region of script_regions(path, source)) {
		const length = (node: ts.Node) =>
			node.getText(region.parsed).split('\n').length;

		const visit = (node: ts.Node, outer: string) => {
			let scope = outer;

			if (is_function(node)) {
				const name = function_name(node);
				scope = outer ? `${outer}.${name}` : name;
				add(scope, line_of(source, region, node), length(node));
			}

			ts.forEachChild(node, (child) => {
				visit(child, scope);
			});
		};

		for (const statement of region.parsed.statements) {
			const block = block_names.get(statement.kind);

			if (block)
				add(
					block,
					line_of(source, region, statement),
					length(statement),
				);
			visit(statement, '');
		}
	}

	const limit = path.endsWith('.svelte')
		? size_limits.svelte_lines
		: size_limits.file_lines;

	const lines = line_count(source);
	const exempt = size_exempt.some((entry) => entry.path === path);

	if (lines > limit && !exempt)
		found.set(path, {
			key: path,
			file: path,
			line: 1,
			lines,
			limit,
			label: 'File',
		});

	return [...found.values()];
}

/**
 * What fails: anything over its limit that the baseline does not
 * list, anything listed that grew, and any entry that no longer
 * matches (the code shrank, moved or went), so a recorded size can
 * only go down.
 */
export function size_issues(
	found: readonly Oversized[],
	baseline: SizeBaseline,
): SizeIssue[] {
	const issues: SizeIssue[] = [];
	const seen = new Set<string>();

	for (const item of found) {
		seen.add(item.key);
		const recorded = baseline[item.key];
		const advice = item.key === item.file ? 'file' : 'block';
		const is = `${item.label} is ${item.lines} lines`;

		if (recorded === undefined)
			issues.push({
				file: item.file,
				line: item.line,
				message: `${is}; the limit is ${item.limit}. ${size_advice[advice]}`,
			});
		else if (item.lines > recorded)
			issues.push({
				file: item.file,
				line: item.line,
				message: `${is}, up from ${recorded}. It was already over the limit of ${item.limit} and may only shrink. ${size_advice[advice]}`,
			});
		else if (item.lines < recorded)
			issues.push({
				file: item.file,
				line: item.line,
				message: `${is}, down from ${recorded}. ${size_advice.lower}`,
			});
	}

	for (const key of Object.keys(baseline)) {
		if (seen.has(key)) continue;

		issues.push({
			file: key.split('#')[0] ?? key,
			line: 1,
			message: `${key} is no longer over its limit. ${size_advice.lower}`,
		});
	}

	return issues;
}

/**
 * The baseline with every entry lowered to the current size and
 * entries that no longer apply removed. Never adds or raises one.
 */
export function lowered(
	found: readonly Oversized[],
	baseline: SizeBaseline,
): Record<string, number> {
	const next: Record<string, number> = {};

	for (const item of found) {
		const recorded = baseline[item.key];

		if (recorded !== undefined)
			next[item.key] = Math.min(recorded, item.lines);
	}

	return Object.fromEntries(
		Object.entries(next).sort(([a], [b]) => a.localeCompare(b)),
	);
}
