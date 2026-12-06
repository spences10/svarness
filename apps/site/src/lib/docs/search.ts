/** Searching the docs in the browser, one section at a time. */
import { doc_path, find_parameter } from './links.ts';
import type { DocLink } from './types.ts';

/** A heading of a doc and the text under it. */
export type DocSection = DocLink & {
	/** The heading's id, or empty for the start of the doc. */
	readonly id: string;
	readonly heading: string;
	readonly text: string;
};

export type DocHit = {
	readonly section: DocSection;
	/** The text around the first word found. */
	readonly excerpt: string;
};

const excerpt_length = 180;

/** What a word counts for, by where it is found. */
const weights = { name: 4, heading: 4, text: 1 } as const;

/** How many times a word can count in one section's text. */
const most_in_text = 5;

/** Whether a doc's title, description or address has what was typed. */
export function doc_matches(doc: DocLink, typed: string) {
	const text = typed.trim().toLowerCase();

	return (
		doc.title.toLowerCase().includes(text) ||
		doc.description.toLowerCase().includes(text) ||
		doc.slug.includes(text)
	);
}

/** The words of a search, as they are looked for. */
export const search_words = (query: string) =>
	query.toLowerCase().match(/[\p{L}\p{N}_@./-]+/gu) ?? [];

function count(text: string, word: string) {
	let found = 0;
	let at = text.indexOf(word);

	while (at >= 0 && found < most_in_text) {
		found += 1;
		at = text.indexOf(word, at + word.length);
	}

	return found;
}

/** How well a section matches; 0 unless every word is in it. */
function score(section: DocSection, words: readonly string[]) {
	const name = section.title.toLowerCase();
	const heading = section.heading.toLowerCase();
	const text = section.text.toLowerCase();
	let total = 0;

	for (const word of words) {
		const points =
			(name.includes(word) ? weights.name : 0) +
			(heading.includes(word) ? weights.heading : 0) +
			count(text, word) * weights.text;

		if (points === 0) return 0;
		total += points;
	}

	return total;
}

function excerpt(section: DocSection, words: readonly string[]) {
	const text = section.text.replace(/\s+/g, ' ');
	const lower = text.toLowerCase();

	const found = words.flatMap((word) => {
		const at = lower.indexOf(word);

		return at < 0 ? [] : [at];
	});

	const start = Math.max(0, Math.min(...found, text.length) - 30);
	const from = found.length > 0 ? start : 0;
	const part = text.slice(from, from + excerpt_length);

	return [
		from > 0 ? '…' : '',
		part,
		from + excerpt_length < text.length ? '…' : '',
	].join('');
}

/** The best section of each doc that has every word, best first. */
export function search_docs(
	sections: readonly DocSection[],
	query: string,
	limit: number,
): DocHit[] {
	const words = search_words(query);

	if (words.length === 0) return [];

	const best = new Map<
		string,
		{ section: DocSection; points: number }
	>();

	for (const section of sections) {
		const points = score(section, words);
		const kept = best.get(section.slug)?.points ?? 0;

		if (points > kept) best.set(section.slug, { section, points });
	}

	return [...best.values()]
		.sort((a, b) => b.points - a.points)
		.slice(0, limit)
		.map(({ section }) => ({
			section,
			excerpt: excerpt(section, words),
		}));
}

/** Where a section is read, with a search's words marked if given. */
export function section_href(
	{ slug, id }: Pick<DocSection, 'slug' | 'id'>,
	query = '',
) {
	const find = query.trim()
		? `?${find_parameter}=${encodeURIComponent(query.trim())}`
		: '';

	return `${doc_path(slug)}${find}${id && `#${id}`}`;
}
