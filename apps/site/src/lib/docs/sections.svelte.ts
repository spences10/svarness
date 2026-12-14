import { doc_commands } from '#lib/messaging.ts';
import { package_manager } from '#lib/package-manager.svelte.ts';
import { resolve } from '$app/paths';
import type { DocSection } from './search.ts';

/**
 * Every section of the docs, for searching: fetched once, the first
 * time anything searches.
 */
class DocSections {
	#source = $state.raw<readonly DocSection[]>([]);

	all = $derived(
		this.#source.map((section) => ({
			...section,
			heading: doc_commands(section.heading, package_manager.current),
			text: doc_commands(section.text, package_manager.current),
		})),
	);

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
			this.#source = await response.json();
			this.progress = 'ready';
		} catch {
			this.progress = 'failed';
		}
	}
}

export const doc_search_sections = new DocSections();
