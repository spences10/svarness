<script lang="ts">
	import { set_primitives } from '@svarness/ui';
	import Splash from '@svarness/ui/splash.svelte';
	import type { ComponentProps } from 'svelte';
	import { terminal_primitives } from '../primitives/index.ts';

	let props: ComponentProps<typeof Splash> = $props();

	set_primitives(terminal_primitives());
</script>

<Splash {...props} />
