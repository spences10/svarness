export type MentionListing = { entries: string[]; omitted: boolean };

export type MentionTarget = {
	name: string;
	kind: string;
	detail: string;
} & (
	| { command: string }
	| { send: (body: string) => Promise<string> }
);

export type MentionProvider = {
	command: string;
	title: string;
	scoped_title: string;
	targets(
		scoped: boolean,
		signal: AbortSignal,
	): Promise<MentionTarget[]>;
};

export type MentionSource = {
	list_files(
		directory: string,
		signal: AbortSignal,
	): Promise<MentionListing>;
	read_file(path: string, signal: AbortSignal): Promise<string>;
};

export function mention_index(entries: readonly string[]) {
	const paths = new Set<string>();

	for (const entry of entries) {
		paths.add(entry);

		for (
			let i = entry.indexOf('/');
			i >= 0;
			i = entry.indexOf('/', i + 1)
		)
			paths.add(entry.slice(0, i + 1));
	}

	return [...paths].sort().map((path) => {
		const folder = path.endsWith('/');
		const target = folder ? path.slice(0, -1) : path;
		const split = target.lastIndexOf('/') + 1;

		return {
			path,
			folder,
			name: target.slice(split),
			parent: path.slice(0, split),
		};
	});
}

type Entry = ReturnType<typeof mention_index>[number] & {
	target?: MentionTarget;
};

function fuzzy_score(
	text: string,
	query: string,
	hits?: Set<number>,
) {
	const contiguous = text.indexOf(query);

	if (contiguous >= 0) {
		if (hits)
			for (let i = 0; i < query.length; i++) hits.add(contiguous + i);

		return contiguous;
	}

	let next = 0;
	let score = 0;

	for (const letter of query) {
		const at = text.indexOf(letter, next);

		if (at < 0) return;
		hits?.add(at);

		if (next === 0) score += at;
		else if (at > next) {
			const boundary = '/._- '.includes(text[at - 1]);
			score += (at - next) * 2 + (boundary ? 1 : 5);
		}

		next = at + letter.length;
	}

	return score;
}

function rank(entry: Entry, query: string) {
	const name = entry.name.toLowerCase();

	if (name === query) return { tier: 0, score: 0 };

	if (name.startsWith(query)) return { tier: 1, score: name.length };
	const file = fuzzy_score(name, query);

	if (file !== undefined) return { tier: 2, score: file };

	if (!entry.parent) return;
	const full = fuzzy_score(entry.path.toLowerCase(), query);

	if (full !== undefined) return { tier: 3, score: full };
}

export function mention_results(
	index: readonly Entry[],
	filter: string,
	recent: readonly string[],
	targets: readonly MentionTarget[] = [],
) {
	const query = filter.toLowerCase();
	const order = new Map(recent.map((path, i) => [path, i]));
	const hits = [];

	for (const target of targets) {
		const entry: Entry = {
			name: target.name,
			path: target.name,
			folder: false,
			parent: '',
			target,
		};

		const match = query ? rank(entry, query) : { tier: 1, score: 0 };

		if (match) hits.push({ entry, ...match, recency: 0 });
	}

	for (const entry of index) {
		const at = order.get(entry.path);

		if (!query) {
			if (at === undefined && entry.parent) continue;
			hits.push({
				entry,
				tier: Number(at === undefined),
				score: at ?? Number(!entry.folder),
				recency: 0,
			});
			continue;
		}

		const match = rank(entry, query);

		if (match)
			hits.push({ entry, ...match, recency: at ?? recent.length });
	}

	return hits
		.sort(
			(a, b) =>
				a.tier - b.tier ||
				a.score - b.score ||
				a.recency - b.recency ||
				a.entry.parent.length - b.entry.parent.length,
		)
		.map((hit) => hit.entry);
}

export function mention_line(entry: Entry, query: string) {
	const needle = query.toLowerCase();
	const hits = new Set<number>();

	const bare =
		fuzzy_score(entry.name.toLowerCase(), needle, hits) !== undefined;

	if (!bare) {
		hits.clear();
		fuzzy_score(entry.path.toLowerCase(), needle, hits);
	}

	const runs: { text: string; hit: boolean; muted: boolean }[] = [];

	function append(text: string, offset: number, muted: boolean) {
		for (const ch of text) {
			const hit = hits.has(offset);
			const last = runs.at(-1);

			if (last?.hit === hit && last.muted === muted) last.text += ch;
			else runs.push({ text: ch, hit, muted });
			offset += ch.toLowerCase().length;
		}
	}

	append(
		entry.name + (entry.folder ? '/' : ''),
		bare ? 0 : entry.parent.toLowerCase().length,
		false,
	);

	if (entry.target) {
		runs.unshift({
			text: entry.target.kind + ' · ',
			hit: false,
			muted: true,
		});
		runs.push({
			text: '  ' + entry.target.detail,
			hit: false,
			muted: true,
		});
	}

	if (entry.parent) {
		runs.push({ text: '  ', hit: false, muted: true });

		if (bare)
			runs.push({ text: entry.parent, hit: false, muted: true });
		else append(entry.parent, 0, true);
	}

	return runs;
}
