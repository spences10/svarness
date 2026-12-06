import { resolve } from '$app/paths';
import type { DocSection } from './search.ts';

/**
 * Every section of the docs, for searching: fetched once, the first
 * time anything searches.
 */
class DocSections {
	all = $state.raw<readonly DocSection[]>([]);

	progress = $state<'unread' | 'loading' | 'ready' | 'failed'>(
		'unread',
	);

	async load() {
		if (this.progress === 'loading' || this.progress === 'ready')
			return;
		this.progress = 'loading';

		try {
			const response = await fetch(resolve('/docs/search.json'));

			if (!response.ok) throw new Error(response.statusText);
			this.all = await response.json();
			this.progress = 'ready';
		} catch {
			this.progress = 'failed';
		}
	}
}

export const doc_search_sections = new DocSections();
