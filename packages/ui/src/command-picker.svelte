<script lang="ts" generics="T extends PickerOption">
	import {
		check_box,
		type PickerOption,
		type ThemeColors,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { get_primitives } from './primitives.ts';
	import { row_duration } from './reveal-rows.svelte.ts';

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

	const { Box, Text, Span, reduced_motion } = get_primitives();

	const animate = $derived(
		animate_open && selected === 0 && !reduced_motion(),
	);

	let opening = $state.raw<Tween<number>>();

	onMount(() => {
		if (!animate || options.length < 2) return;
		let target = $state(1);

		const count = Tween.of(() => target, {
			// Typing or moving the selection finishes the reveal immediately.
			get duration() {
				return animate ? row_duration(target - 1) : 0;
			},
		});

		opening = count;
		target = options.length;

		return () => void count.set(target, { duration: 0 });
	});

	const visible = $derived(
		opening && opening.current < opening.target
			? options.slice(0, Math.round(opening.current))
			: options,
	);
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
