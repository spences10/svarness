<script lang="ts">
	// Test-only: the composer with the page's primitives set, as the app does.
	import { set_primitives } from '@svarness/ui';
	import type { ComponentProps } from 'svelte';
	import Composer from '../composer.svelte';
	import { web_primitives } from '../primitives/index.ts';
	import { BrowserDraft } from '../browser-draft.svelte.ts';

	let {
		text = '',
		...props
	}: ComponentProps<typeof Composer> & { text?: string } = $props();

	const draft = $derived(Object.assign(new BrowserDraft(), { text }));

	set_primitives(web_primitives());
</script>

<Composer {draft} {...props} />
