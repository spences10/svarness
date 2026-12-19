import type { WidgetSourceInfo } from '@svarness/domain';

const source_aliases = new Map([['status', 'git_status']]);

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

export function watch_completion(
	prefix: string,
	sources: readonly WidgetSourceInfo[],
) {
	// Unlike a full-prefix command, /watch replaces only the last token.
	const words = prefix.split(/\s+/);
	const query = words[words.length - 1];

	if (words.length === 1) {
		const options = sources.flatMap((s) =>
			s.name.startsWith(query) && s.name !== query
				? [{ id: s.name, label: s.name, description: s.description }]
				: [],
		);

		return { query, options };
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

	return { query, options };
}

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
