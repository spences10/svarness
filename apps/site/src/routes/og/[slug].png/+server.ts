import { doc_card, docs_card, site_card } from '#lib/og/cards.ts';
import { docs } from '#lib/server/docs.ts';
import { render_card } from '#lib/server/og/render.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

// Each card is drawn once, when the site is built, and served as a file.
export const prerender = true;

const all_cards = [site_card, docs_card, ...docs.map(doc_card)];

export const entries: EntryGenerator = () =>
	all_cards.map((card) => ({ slug: card.slug }));

/** The share card of a page or doc, as a PNG. */
const get_card: RequestHandler = async ({ params }) => {
	const card = all_cards.find(({ slug }) => slug === params.slug);

	if (!card) error(404);

	return new Response(await render_card(card), {
		headers: { 'content-type': 'image/png' },
	});
};

export { get_card as GET };
