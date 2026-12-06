/**
 * The share cards: the image a link to a page shows when it is posted
 * somewhere. One per page, drawn from its title and description when
 * the site is built (src/lib/server/og/render.ts), so none is made by
 * hand.
 */
import type { DocLink } from '#lib/docs/types.ts';
import { chrome_copy, docs_copy, product } from '#lib/messaging.ts';

export const card_width = 1200;
export const card_height = 630;

export type Card = {
	/** The file name: `/og/<slug>.png`. */
	readonly slug: string;
	readonly title: string;
	readonly description: string;
	/** The small line above the title. */
	readonly category: string;
};

/** The card for `/`, and for any address with no card of its own. */
export const site_card: Card = {
	slug: 'site',
	title: product.tagline,
	description: product.description,
	category: chrome_copy.card.site,
};

export const docs_card: Card = {
	slug: 'docs',
	title: docs_copy.title,
	description: docs_copy.description,
	category: chrome_copy.card.docs,
};

/** A doc's card, named after it with `docs-` in front. */
export const doc_card = (doc: DocLink): Card => ({
	slug: `docs-${doc.slug}`,
	title: doc.title,
	description: doc.description,
	category: chrome_copy.card.docs,
});

/** Where a card's image is served. */
export const card_path = (card: Card) => `/og/${card.slug}.png`;
