<script lang="ts" generics="T extends PickerOption">
	import {
		check_box,
		type PickerOption,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';
	import { opening_rows } from './reveal-rows.svelte.ts';

	let {
		options,
		animate_open = false,
		selected,
		theme,
		checked,
		grouped = false,
		empty = 'No matches',
		footer,
		title,
		onchoose,
		onclose,
	}: {
		// The rows to show, already filtered and windowed to what fits.
		options: readonly T[];
		animate_open?: boolean;
		// The index in `options` of the selected row; -1 for none.
		selected: number;
		theme: ThemeColors;
		// Whether each checkable choice (by id) is checked, shown as [x] and
		// [ ]; others have no box.
		checked?: ReadonlyMap<string, boolean>;
		// Draw a heading above each run of one group.
		grouped?: boolean;
		empty?: string;
		// The line of keys under the rows; clicking it closes the picker.
		footer?: string;
		// Given, the picker draws its own frame and this title; without it the
		// app draws the frame (the terminal puts the title in its border).
		title?: string;
		onchoose: (option: T) => void;
		onclose?: () => void;
	} = $props();

	const { Box, Text, Span } = get_primitives();

	const count = opening_rows(
		() => animate_open && selected === 0,
		() => options.length,
	);

	const visible = $derived(options.slice(0, count()));
</script>

{#snippet rows()}
	{#each visible as option, i (option.id)}
		{#if grouped && (i === 0 || option.group !== options[i - 1].group)}
			<Text fg={theme.muted} content={option.group ?? ''} />
		{/if}
		<!-- pre: the two-column marker and group indent are spaces, which
		     would otherwise collapse to one, shifting the row. -->
		<Text
			pre
			fg={i === selected ? theme.accent : theme.text}
			onclick={() => onchoose(option)}
			>{(i === selected ? '› ' : '  ') +
				(grouped ? '  ' : '') +
				check_box(checked?.get(option.id)) +
				option.label}{option.marker
				? ' ' + option.marker
				: ''}{option.description
				? ' · ' + option.description
				: ''}{#if option.hint}<Span fg={theme.muted}
					>{' ' + option.hint}</Span
				>{/if}</Text
		>
	{:else}
		<Text fg={theme.warning} content={empty} />
	{/each}
	{#if footer}
		<Text fg={theme.muted} onclick={onclose} content={footer} />
	{/if}
{/snippet}

{#if title !== undefined}
	<Box
		border
		borderColor={theme.border}
		backgroundColor={theme.surface}
		paddingX={1}
		flexShrink={0}
	>
		<Text fg={theme.accent} bold content={title} />
		{@render rows()}
	</Box>
{:else}
	{@render rows()}
{/if}
