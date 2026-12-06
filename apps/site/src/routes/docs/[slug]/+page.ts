import { load_doc } from '#lib/docs/documents.ts';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ data }) => {
	const document = await load_doc(data.doc.slug);

	if (!document) error(404);

	return { ...data, document };
};
