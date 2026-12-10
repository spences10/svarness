<script lang="ts">
	// Test-only: the queue list drawn with the page's primitives, as the app does.
	import { set_primitives } from '@svarness/ui';
	import QueueList from '@svarness/ui/queue-list.svelte';
	import { css_theme } from '@svarness/view';
	import type { WireQueued } from '../../wire/index.ts';
	import { web_primitives } from '../primitives/index.ts';

	let { items }: { items: readonly WireQueued[] } = $props();

	set_primitives(web_primitives());
</script>

<QueueList
	{items}
	theme={css_theme}
	onedit={() => {}}
	onremove={() => {}}
/>
