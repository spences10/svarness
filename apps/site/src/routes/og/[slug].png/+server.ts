import {
	doc_card,
	docs_card,
	security_card,
	site_card,
} from '#lib/og/cards.ts';
import { docs } from '#lib/server/docs.ts';
import { extension_previews } from '#lib/server/extensions.ts';
import { render_card } from '#lib/server/og/render.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

const all_cards = [
	site_card,
	security_card,
	docs_card,
	...docs.map(doc_card),
	...extension_previews.values(),
];

export const entries: EntryGenerator = () =>
	all_cards.map((card) => ({ slug: card.slug }));

const get_card: RequestHandler = async ({ params }) => {
	const card = all_cards.find(({ slug }) => slug === params.slug);

	if (!card) error(404);

	return new Response(await render_card(card), {
		headers: { 'content-type': 'image/png' },
	});
};

export { get_card as GET };
