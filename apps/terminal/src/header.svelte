<script lang="ts">
	import { clip_label } from '@svarness/app/status';
	import { string_width } from '@svarness/app/string-width';
	import { brand_text, type Theme } from '@svarness/presentation';
	import { use_dimensions } from './dimensions.ts';
	import Box from './primitives/box.svelte';
	import Text from './primitives/text.svelte';

	let { theme, label }: { theme: Theme; label: string } = $props();

	const dimensions = use_dimensions();

	const room = $derived(
		dimensions.width - string_width(brand_text) - 5,
	);
</script>

<Box
	flexDirection="row"
	height={1}
	flexShrink={0}
	justifyContent="space-between"
>
	<Text bold fg={theme.accent} content={brand_text} />
	<Text fg={theme.muted} content={clip_label(label, room)} />
</Box>
