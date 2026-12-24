import { render_tool_signature } from './declarations.ts';
import type { ToolInfo } from './types.ts';

export {
	render_tool_output_type,
	render_tool_sample,
	render_tool_signature,
	resolve_schema_ref,
	schema_to_type,
} from './declarations.ts';

// `api()` shows this many tools per query unless the script passes a count.
const default_limit = 10;

const max_summary_chars = 80;

type Spec =
	| { kind: 'search'; text: string }
	| { kind: 'group'; name: string }
	| { kind: 'prefix'; text: string };

type Query = Spec & { limit: number | undefined };

type Rank = { tool: ToolInfo; score: number; matched: number };

/** The words a tool's name, description or group is matched against. */
function words(text: string): string[] {
	return text
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
}

/** `git__status` names the `git` namespace. */
function namespace_of(tool: ToolInfo): string | undefined {
	const at = tool.name.indexOf('__');

	return at > 0 ? tool.name.slice(0, at) : undefined;
}

/** The dotted `script_path` a script may call in place of the flat name. */
function alias_of(tool: ToolInfo): string | undefined {
	const path = tool.script_path;

	return typeof path === 'string' && path !== '' ? path : undefined;
}

/**
 * The `script_path` each tool exposes, by tool name. A path two tools claim,
 * one that is a prefix of another path, and one whose first segment is a
 * registered name stay unexposed, so a script is never sent to another table.
 */
export function exposed_paths(
	tools: readonly ToolInfo[],
): Map<string, string> {
	const claims = new Map<string, string>();

	for (const tool of tools) {
		const path = tool.script_path;

		if (typeof path !== 'string' || path === '') continue;

		const owner = claims.get(path);

		if (owner === undefined) claims.set(path, tool.name);
		else if (owner !== tool.name) claims.set(path, '');
	}

	const claimed = [...claims.keys()].filter(
		(path) => claims.get(path) !== '',
	);

	const names = new Set(tools.map((tool) => tool.name));
	const paths = new Map<string, string>();

	for (const path of claimed) {
		const owner = claims.get(path);
		const parts = path.split('.');

		if (owner === undefined || parts.some((part) => part === ''))
			continue;

		if (names.has(parts[0] ?? '')) continue;

		const overlaps = claimed.some(
			(other) =>
				other !== path &&
				(other.startsWith(path + '.') ||
					path.startsWith(other + '.')),
		);

		if (overlaps) continue;

		paths.set(owner, path);
	}

	return paths;
}

/** Tools as a script can call them: an unexposed `script_path` is dropped. */
function script_view(tools: readonly ToolInfo[]): ToolInfo[] {
	const paths = exposed_paths(tools);

	return tools.map((tool) => {
		const path = paths.get(tool.name);
		const view: ToolInfo = { ...tool };

		if (path === undefined) delete view.script_path;
		else view.script_path = path;

		return view;
	});
}

/** `workspace.list` names the `workspace` namespace. */
function alias_namespace(tool: ToolInfo): string | undefined {
	const path = alias_of(tool);

	if (path === undefined) return undefined;

	const at = path.indexOf('.');

	return at > 0 ? path.slice(0, at) : undefined;
}

function summary(text: string | undefined): string {
	if (!text) return '';

	const flat = text.replace(/\s+/g, ' ').trim();

	return flat.length <= max_summary_chars
		? flat
		: `${flat.slice(0, max_summary_chars - 1).trimEnd()}…`;
}

function count(limit: number | undefined, available: number): number {
	if (limit === undefined || limit === Infinity) return available;

	if (!Number.isFinite(limit) || limit <= 0) return 0;

	return Math.min(Math.floor(limit), available);
}

function rank_tool(
	tool: ToolInfo,
	tokens: readonly string[],
	phrase: string,
): Rank {
	const name = tool.name.toLowerCase();
	const description = (tool.description ?? '').toLowerCase();
	const group = (tool.group ?? '').toLowerCase();
	const namespace = (namespace_of(tool) ?? '').toLowerCase();
	const alias = (alias_of(tool) ?? '').toLowerCase();
	const alias_words = words(alias);
	const parts = words(tool.name);
	const description_words = words(description);

	let score = 0;
	let matched = 0;

	if (phrase) {
		if (name === phrase) score += 1000;
		else if (alias === phrase) score += 900;
		else if (parts.includes(phrase)) score += 260;
		else if (namespace === phrase) score += 220;
		else if (group === phrase) score += 200;
		else if (name.includes(phrase)) score += 90;

		if (description.includes(phrase)) score += 20;
	}

	for (const token of tokens) {
		let hit = 0;

		if (name === token) hit = 500;
		else if (alias === token) hit = 480;
		else if (parts.includes(token)) hit = 150;
		else if (alias_words.includes(token)) hit = 140;
		else if (namespace === token) hit = 130;
		else if (name.includes(token)) hit = 100;
		else if (alias.includes(token)) hit = 90;

		if (group === token) hit = Math.max(hit, 80);
		else if (group.includes(token)) hit = Math.max(hit, 40);

		if (description_words.includes(token)) hit = Math.max(hit, 30);
		else if (description.includes(token)) hit = Math.max(hit, 12);

		if (hit) matched++;
		score += hit;
	}

	return { tool, score, matched };
}

function by_rank(a: Rank, b: Rank): number {
	return (
		b.score - a.score ||
		a.tool.name.length - b.tool.name.length ||
		a.tool.name.localeCompare(b.tool.name)
	);
}

/** Every word must match; when none does, the tools that match any word. */
function ranked(
	tools: readonly ToolInfo[],
	query: string,
): ToolInfo[] {
	const text = query.trim();
	const tokens = words(text);

	if (!tokens.length) return [...tools];

	const ranks = tools.map((tool) =>
		rank_tool(tool, tokens, text.toLowerCase()),
	);

	const every = ranks
		.filter((rank) => rank.matched === tokens.length)
		.sort(by_rank);

	if (every.length) return every.map((rank) => rank.tool);

	return ranks
		.filter((rank) => rank.matched > 0)
		.sort(by_rank)
		.map((rank) => rank.tool);
}

/**
 * Tools ranked by relevance to `query` over name, alias, description and
 * group. Every word must match; when none does, the tools that match any word
 * are returned instead. An empty query lists the tools in their given order.
 */
export function search_tools(
	tools: readonly ToolInfo[],
	query: string,
	limit?: number,
): ToolInfo[] {
	const view = script_view(tools);
	const cap = count(limit, view.length);

	return ranked(view, query).slice(0, cap);
}

function spec_of(text: string): Spec | undefined {
	const trimmed = text.trim();

	if (!trimmed) return undefined;

	if (trimmed.startsWith('@') && trimmed.length > 1)
		return { kind: 'group', name: trimmed.slice(1) };

	if (trimmed.endsWith('*') && trimmed.length > 1)
		return { kind: 'prefix', text: trimmed.slice(0, -1) };

	return { kind: 'search', text: trimmed };
}

function named(value: Record<string, unknown>): Spec | undefined {
	const name = value.group ?? value.namespace;

	if (typeof name === 'string' && name.trim())
		return { kind: 'group', name: name.trim() };

	if (typeof value.query === 'string') return spec_of(value.query);

	return undefined;
}

/**
 * Parse `api()`'s arguments: query strings, a count, and
 * `{ query, group, namespace, limit }` objects.
 */
function queries_of(args: readonly unknown[]) {
	const specs: Spec[] = [];
	let limit: number | undefined;

	for (const arg of args) {
		if (typeof arg === 'number') {
			limit = arg;

			continue;
		}

		if (typeof arg === 'string') {
			const spec = spec_of(arg);

			if (spec) specs.push(spec);

			continue;
		}

		if (!arg || typeof arg !== 'object' || Array.isArray(arg))
			continue;

		// SAFETY: the branch above rules out null, arrays and primitives.
		const value = arg as Record<string, unknown>;

		if (typeof value.limit === 'number') limit = value.limit;

		const spec = named(value);

		if (spec) specs.push(spec);
	}

	return {
		queries: specs.map((spec) => ({ ...spec, limit })),
		limit,
	};
}

function in_group(tool: ToolInfo, name: string): boolean {
	const wanted = name.toLowerCase();

	return (
		(tool.group ?? '').toLowerCase() === wanted ||
		(namespace_of(tool) ?? '').toLowerCase() === wanted ||
		(alias_namespace(tool) ?? '').toLowerCase() === wanted
	);
}

function starts_with(tool: ToolInfo, prefix: string): boolean {
	const wanted = prefix.toLowerCase();

	return (
		tool.name.toLowerCase().startsWith(wanted) ||
		(namespace_of(tool) ?? '').toLowerCase().startsWith(wanted) ||
		(alias_of(tool) ?? '').toLowerCase().startsWith(wanted)
	);
}

function find(tools: readonly ToolInfo[], query: Query): ToolInfo[] {
	switch (query.kind) {
		case 'group':
			return tools.filter((tool) => in_group(tool, query.name));
		case 'prefix':
			return tools
				.filter((tool) => starts_with(tool, query.text))
				.sort((a, b) => a.name.localeCompare(b.name));
		default:
			return ranked(tools, query.text);
	}
}

function line(tool: ToolInfo): string {
	const group = tool.group ? `[${tool.group}] ` : '';
	const alias = alias_of(tool);
	const summary_text = summary(tool.description);

	return `${group}${render_tool_signature(tool, { inline: true })}${
		alias === undefined ? '' : ` (tools.${alias})`
	}${summary_text ? ` — ${summary_text}` : ''}`;
}

function label(query: Query): string {
	switch (query.kind) {
		case 'group':
			return `group ${query.name}`;
		case 'prefix':
			return `${query.text}*`;
		default:
			return `'${query.text}'`;
	}
}

/** The argument that asks `api()` for this query again. */
function argument(query: Query): string {
	switch (query.kind) {
		case 'group':
			return `{group: '${query.name}'}`;
		case 'prefix':
			return `'${query.text}*'`;
		default:
			return `'${query.text}'`;
	}
}

function more(query: Query, limit: number): string {
	return `api(${argument(query)}, ${limit}) shows more.`;
}

function section(
	tools: readonly ToolInfo[],
	query: Query,
	shown: Set<string>,
): string[] {
	const found = find(tools, query);

	if (!found.length)
		return [
			`${label(query)}: no tool matches. ALL_TOOLS lists every name; api() lists all signatures.`,
		];

	const fresh = found.filter((tool) => !shown.has(tool.name));

	for (const tool of fresh) shown.add(tool.name);

	if (!fresh.length)
		return [`${label(query)}: every match was listed above.`];

	const cap = count(query.limit ?? default_limit, fresh.length);

	const total =
		fresh.length === found.length
			? `${found.length}`
			: `${fresh.length} of ${found.length}`;

	const lines = [
		`${label(query)}: ${total} ${found.length === 1 ? 'tool' : 'tools'}`,
	];

	for (const tool of fresh.slice(0, cap)) lines.push(line(tool));

	if (fresh.length > cap)
		lines.push(
			`… ${fresh.length - cap} more. ${more(query, fresh.length)}`,
		);

	return lines;
}

/**
 * The catalog a script searches from: `api()` lists every tool and its
 * signature; each further argument adds a ranked section (a query string, a
 * `name*` prefix, `@group`, or `{ query, group, namespace, limit }`). Tools
 * already listed in an earlier section are not repeated. A number sets the
 * count shown per section.
 */
export function api(
	tools: readonly ToolInfo[],
	...args: unknown[]
): string {
	if (!tools.length) return 'No tools are available in this script.';

	const view = script_view(tools);
	const { queries, limit } = queries_of(args);

	if (!queries.length) {
		const cap = count(limit ?? default_limit, view.length);

		const lines = [
			`${view.length} ${view.length === 1 ? 'tool' : 'tools'}`,
		];

		for (const tool of view.slice(0, cap)) lines.push(line(tool));

		if (view.length > cap)
			lines.push(
				`… ${view.length - cap} more. api(${Math.max(default_limit * 2, 20)}) lists more.`,
			);

		return lines.join('\n');
	}

	const shown = new Set<string>();

	return queries
		.map((query) => section(view, query, shown).join('\n'))
		.join('\n\n');
}
