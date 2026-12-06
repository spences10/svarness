import { landing_copy } from '#lib/messaging.ts';
import { find_doc } from '#lib/server/docs.ts';
import { bar } from '@svarness/view';
import type { PageServerLoad } from './$types';

/**
 * The made-up numbers the landing page's mock replies draw, with the
 * app's own bar helper (packages/view/src/bars.ts), so the mocks draw
 * them as the terminal does.
 */
const tests = [
	{ label: 'core', value: 36 },
	{ label: 'model', value: 28 },
	{ label: 'views', value: 110 },
];

const most = Math.max(...tests.map((row) => row.value));

/** The doc each feature links to; a missing one fails the build. */
const feature_docs = landing_copy.features.map(({ doc }) => {
	const found = find_doc(doc);

	if (!found)
		throw new Error(
			`The landing page links to docs/${doc}.md, which is not published.`,
		);

	return found;
});

export const load: PageServerLoad = () => ({
	feature_docs,
	chart: tests.map((row) => ({
		...row,
		bar: bar(row.value / most, 18),
	})),
	// `::progress(value=3, max=5, label="Steps")` draws 20 cells.
	progress: bar(3 / 5, 20),
});
