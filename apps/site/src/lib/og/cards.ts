import type { DocLink } from '#lib/docs/types.ts';
import { chrome_copy, docs_copy, product } from '#lib/messaging.ts';

export const card_width = 1200;
export const card_height = 630;

export type Card = {
	readonly slug: string;
	readonly title: string;
	readonly description: string;
	readonly category: string;
};

export const site_card: Card = {
	slug: 'site',
	title: product.tagline,
	description: product.description,
	category: chrome_copy.card.site,
};

export const security_card: Card = {
	slug: 'security',
	title: chrome_copy.security,
	description:
		'What svarness sends to your model provider, what stays on your machine and how to review a deployment or report a vulnerability.',
	category: chrome_copy.card.site,
};

export const docs_card: Card = {
	slug: 'docs',
	title: docs_copy.title,
	description: docs_copy.description,
	category: chrome_copy.card.docs,
};

export const doc_card = (doc: DocLink): Card => ({
	slug: `docs-${doc.slug}`,
	title: doc.title,
	description: doc.description,
	category: chrome_copy.card.docs,
});

export const card_path = (card: Card) => `/og/${card.slug}.png`;
