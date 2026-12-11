<script lang="ts">
	import type { PixelsProps } from '@svarness/ui';
	import Pixels from '../primitives/pixels.svelte';

	let props: PixelsProps = $props();
</script>

<Pixels {...props} />
