<script lang="ts">
	import type { AppServices } from '@svarness/app/services';
	import { pin_column_width } from '@svarness/app/widgets/pins';
	import type { Widget } from '@svarness/core';
	import type { Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import type { Snippet } from 'svelte';
	import {
		reserve_pin_space,
		use_dimensions,
	} from '../dimensions.ts';
	import PinnedTrace from '../trace/pinned.svelte';
	import PinnedColumn from './pinned/column.svelte';
	import PinnedStrip from './pinned/strip.svelte';

	let {
		children,
		widgets,
		preferred,
		theme,
		services,
		trace = $bindable(false),
		onopen,
		onclose,
	}: {
		children: Snippet;
		widgets: readonly Widget[];
		preferred: number;
		theme: Theme;
		services?: AppServices;
		trace?: boolean;
		onopen: () => void;
		onclose: (id: number) => void;
	} = $props();

	const { Box } = get_primitives();
	const dimensions = use_dimensions();

	const column = $derived(
		pin_column_width(dimensions.width, preferred),
	);

	const reserved = $derived(
		column && (trace || widgets.length) ? column + 1 : 0,
	);

	reserve_pin_space(() => reserved);
</script>

{#snippet pins()}
	{#if trace}
		<PinnedTrace
			{services}
			{theme}
			{column}
			{onopen}
			onclose={() => (trace = false)}
		/>
	{/if}
	{#if widgets.length}
		{#if column}
			<Box flexGrow={1}>
				<PinnedColumn {widgets} width={column} {theme} {onclose} />
			</Box>
		{:else}
			<PinnedStrip {widgets} {theme} {onclose} />
		{/if}
	{/if}
{/snippet}

<Box flexDirection="row" flexGrow={1} height={1}>
	{@render children()}
	{#if reserved}
		<Box width={reserved} flexShrink={0}>{@render pins()}</Box>
	{/if}
</Box>
{#if !column}{@render pins()}{/if}
