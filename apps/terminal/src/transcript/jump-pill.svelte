<script lang="ts">
	import { string_width } from '@svarness/app/string-width';
	import type { Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import { jump_pill_layout, use_dimensions } from '../dimensions.ts';
	import type { ScrollWatch } from '../scroll-watch.svelte.ts';

	const label = '↓ Jump to bottom';
	const keys = '   Ctrl+End';
	const width = string_width(label + keys) + 4;

	const { Box, Text } = get_primitives();
	const dimensions = use_dimensions();
	const layout = $derived(jump_pill_layout(dimensions.height));

	let {
		theme,
		scroll,
	}: {
		theme: Theme;
		scroll: ScrollWatch;
	} = $props();
</script>

{#if scroll.behind}
	<box
		position="absolute"
		bottom={layout.bottom}
		left="50%"
		marginLeft={-Math.floor(width / 2)}
		{width}
	>
		<Box
			border={layout.framed ? true : ['left', 'right']}
			borderColor={theme.accent}
			backgroundColor={theme.background}
			paddingX={1}
			flexDirection="row"
			onclick={() => scroll.glide('bottom')}
		>
			<Text selectable={false} fg={theme.text} content={label} />
			<Text
				pre
				bold
				selectable={false}
				fg={theme.muted}
				content={keys}
			/>
		</Box>
	</box>
{/if}
