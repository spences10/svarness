// A compiled view runs outside any bundle, but it must share the host's
// Svelte runtime and @svarness/ui: a second copy of Svelte would not see the
// host's component context. So a view's imports are not resolved from disk.
// Each one becomes a lookup in a table of modules the host put on globalThis
// under view_modules, and an import the host does not offer is an error.

import { initSync, parse } from 'es-module-lexer';

export const view_modules = Symbol.for('svarness.view-modules');

// Module specifier to the module's exports.
export type ViewModules = Record<string, Record<string, unknown>>;

// Svelte prints each import on its own line, before any other code.
const import_line =
	/^import\s+(?:(.+?)\s+from\s+)?(['"])([^'"]+)\2;?$/;

const named_imports = /^\{(.*)\}$/;

function bindings(clause: string, table: string): string[] {
	const out: string[] = [];
	let rest = clause.trim();
	const star = /^\*\s+as\s+([\w$]+)$/.exec(rest);

	if (star) return [`const ${star[1]} = ${table};`];
	const named = rest.indexOf('{');

	const default_part = (
		named === -1 ? rest : rest.slice(0, named)
	).replace(/,\s*$/, '');

	if (default_part.trim()) {
		if (!/^[\w$]+$/.test(default_part.trim()))
			throw new Error(`Unexpected view import: ${clause}`);
		out.push(`const ${default_part.trim()} = ${table}.default;`);
	}

	if (named !== -1) {
		rest = rest.slice(named);
		const inner = named_imports.exec(rest);

		if (!inner) throw new Error(`Unexpected view import: ${clause}`);

		const names = inner[1]
			.split(',')
			.map((part) => part.trim())
			.filter(Boolean)
			.map((part) => {
				const m = /^([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(part);

				if (!m) throw new Error(`Unexpected view import: ${clause}`);

				return m[2] ? `${m[1]}: ${m[2]}` : m[1];
			});

		out.push(`const { ${names.join(', ')} } = ${table};`);
	}

	return out;
}

// The compiled view with its imports replaced by lookups in the table. Throws
// if it imports anything not in `available`, or anything after its imports.
export function link_view(
	code: string,
	available: readonly string[],
): string {
	const lines = code.split('\n');

	const head = [
		'const __modules = globalThis[Symbol.for("svarness.view-modules")];',
	];

	let i = 0;

	for (; i < lines.length; i++) {
		const line = lines[i].trim();

		if (!line) continue;
		const m = import_line.exec(line);

		if (!m) break;
		const [, clause, , spec] = m;

		if (!available.includes(spec))
			throw new Error(`A view cannot import ${spec}.`);

		if (clause)
			head.push(
				...bindings(clause, `__modules[${JSON.stringify(spec)}]`),
			);
	}

	const body = lines.slice(i).join('\n');
	initSync();
	const [left_over] = parse(body);

	if (left_over.length)
		throw new Error(
			`A view cannot import ${left_over[0]?.n ?? 'a computed specifier'}.`,
		);

	return `${head.join('\n')}\n${body}`;
}
