<script lang="ts">
	import type { ImageProps } from '@svarness/ui';
	import Text from './text.svelte';

	// No pixels in a terminal: the chip text stands for the picture.
	let { label, fg }: ImageProps = $props();
</script>

<Text {fg} content={label} />
