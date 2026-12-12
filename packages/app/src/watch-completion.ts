import type { WidgetSourceInfo } from '@svarness/core';
import type { AgentNav } from './agent/nav.svelte.ts';
import { agent_completion } from './agent/slash.ts';
import type { Choice } from './commands/commands.ts';
import { range_completion } from './commands/observability-command.ts';
import { storage_completion } from './commands/storage-command.ts';

// Short names that do not start the source name.
const source_aliases = new Map([['status', 'git_status']]);

// A source by exact name, alias, or the one source whose name starts with the
// text (`git` is `git_status`). Several matches resolve to none.
export function find_source<T extends { name: string }>(
	name: string | undefined,
	sources: readonly T[],
): T | undefined {
	if (!name) return undefined;
	const exact = sources.find((s) => s.name === name);

	if (exact) return exact;
	const alias = source_aliases.get(name);
	const aliased = alias && sources.find((s) => s.name === alias);

	if (aliased) return aliased;
	const starts = sources.filter((s) => s.name.startsWith(name));

	return starts.length === 1 ? starts[0] : undefined;
}

export type WatchCompletion = {
	// The text being completed, replaced by the chosen option's id.
	query: string;
	options: Choice[];
	// The picker's heading; `/watch` when absent.
	title?: string;
};

// Source names after `/watch `, then `key=` arguments the source takes and the
// draft does not yet have. Undefined when there is nothing to complete.
export function watch_completion(
	draft: string,
	sources: readonly WidgetSourceInfo[],
): WatchCompletion | undefined {
	const match = /^\/watch\s+([\s\S]*)$/.exec(draft);

	if (!match) return undefined;
	const words = match[1].split(/\s+/);
	const query = words[words.length - 1];

	if (words.length === 1) {
		const options = sources.flatMap((s) =>
			s.name.startsWith(query) && s.name !== query
				? [{ id: s.name, label: s.name, description: s.description }]
				: [],
		);

		return options.length ? { query, options } : undefined;
	}

	const source = find_source(words[0], sources);

	if (!source || query.includes('=') || /^["']/.test(query))
		return undefined;

	const given = new Set(
		words.slice(1, -1).map((w) => w.split('=')[0]),
	);

	const options = Object.entries(source.args).flatMap(([key, spec]) =>
		key.startsWith(query) && !given.has(key)
			? [
					{
						id: key + '=',
						label: key + '=',
						description: spec.description,
					},
				]
			: [],
	);

	return options.length ? { query, options } : undefined;
}

// The draft with the last word replaced by a chosen option. A source name is
// followed by a space; an argument ends at `=` for its value.
export function apply_completion(
	draft: string,
	query: string,
	option: Choice,
) {
	const head = draft.slice(0, draft.length - query.length);

	return head + option.id + (option.id.endsWith('=') ? '' : ' ');
}

// What Tab completes after a command: the sources after `/watch `, the
// ranges after `/observability `, `compact` after `/storage `.
export const completion_at = (
	draft: string,
	sources: readonly WidgetSourceInfo[],
	agents: AgentNav['rows'],
) =>
	watch_completion(draft, sources) ??
	range_completion(draft) ??
	storage_completion(draft) ??
	agent_completion(draft, agents);

// A source may be a short name: `git` is `git_status`.
// `file greet.ts`, `file path="my file.ts"`, `usage scope=workspace`. A value
// with no key fills the first required argument that is still empty.
export function parse_watch(
	args: string,
	sources: readonly WidgetSourceInfo[],
) {
	const tokens =
		args.match(/(?:[\w-]+=)?(?:"(?:[^"\\]|\\.)*"|\S+)/g) ?? [];

	const [name, ...rest] = tokens;
	const source = find_source(name, sources);

	if (!source)
		throw new Error(
			`Usage: /watch <source> [key=value …]. Sources: ${sources.map((s) => s.name).join(', ') || 'none'}.`,
		);
	const values: Record<string, string> = {};
	const positional: string[] = [];

	for (const token of rest) {
		const match = /^([\w-]+)=([\s\S]*)$/.exec(token);

		const [key, raw] = match
			? [match[1], match[2]]
			: [undefined, token];

		let value = raw;

		if (/^".*"$/s.test(raw))
			try {
				value = JSON.parse(raw);
			} catch {
				value = raw.slice(1, -1);
			}

		if (key) values[key] = value;
		else positional.push(value);
	}

	for (const value of positional) {
		const key = Object.entries(source.args).find(
			([k, spec]) => spec.required && !(k in values),
		)?.[0];

		if (!key)
			throw new Error(`${source.name} takes no more arguments.`);
		values[key] = value;
	}

	return { source: source.name, args: values };
}
