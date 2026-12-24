<script lang="ts">
	import type { Theme } from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { use_dimensions } from '../dimensions.ts';
	import Box from '../primitives/box.svelte';
	import Preview from './preview.svelte';

	let {
		theme,
		preview,
		expanded,
		destination,
		text,
		images = 0,
		children,
	}: {
		theme: Theme;
		preview: boolean;
		expanded: boolean;
		destination: string;
		text: string;
		images?: number;
		children: Snippet<[boolean, number]>;
	} = $props();

	const dimensions = use_dimensions();
	let width = $state(0);
	const beside = $derived(width >= 96);

	const preview_width = $derived(
		preview && beside ? Math.floor(width / 2) : 0,
	);

	function measure(this: { width: number }) {
		width = this.width;
	}
</script>

<box
	flexDirection={beside ? 'row-reverse' : 'column'}
	flexShrink={0}
	onSizeChange={measure}
>
	{#if preview && width}
		<Preview
			{theme}
			{destination}
			text={text.trim()}
			{images}
			width={preview_width || width}
			height={Math.max(
				4,
				Math.floor((dimensions.height * (beside ? 2 : 1)) / 3),
			)}
		/>
	{/if}
	<Box flexGrow={1} flexBasis={beside ? 0 : 'auto'} minWidth={0}>
		{@render children(
			preview ? beside : expanded,
			width - preview_width,
		)}
	</Box>
</box>
