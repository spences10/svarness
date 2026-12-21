import { doc_headings, docs, find_doc } from '#lib/server/docs.ts';
import { moved_extension_sections } from '#lib/server/extensions.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () =>
	docs.map(({ slug }) => ({ slug }));

export const load: PageServerLoad = ({ params }) => {
	const doc = find_doc(params.slug);

	if (!doc) error(404);

	return {
		doc,
		headings: doc_headings(doc.slug),
		moved:
			doc.slug === 'custom-extensions'
				? moved_extension_sections()
				: null,
	};
};
