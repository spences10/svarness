<script lang="ts">
	// Test-only: the composer with the page's primitives set, as the app does.
	import { set_primitives } from '@svarness/ui';
	import type { ComponentProps } from 'svelte';
	import Composer from '../composer.svelte';
	import { web_primitives } from '../primitives/index.ts';

	let props: ComponentProps<typeof Composer> = $props();

	set_primitives(web_primitives());
</script>

<Composer {...props} />
