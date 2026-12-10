<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton } from 'opentui-svelte/core';
	import { use_dimensions } from '../dimensions.ts';

	let {
		title,
		options,
		query,
		theme,
		onchoose,
		onclose,
		oncomplete,
		onfilter,
		checked,
		ontoggle,
		placeholder = 'Type to filter…',
		empty = 'No matches',
	}: {
		title: string;
		options: readonly Choice[];
		query?: string;
		theme: Theme;
		onchoose: (option: Choice) => void;
		onclose: () => void;
		oncomplete?: (option: Choice) => void;
		onfilter?: (filter: string) => void;
		// Whether each checkable choice (by id) is checked, shown as [x] and
		// [ ]; others have no box. Space toggles one through `ontoggle` while
		// the filter is empty.
		checked?: ReadonlyMap<string, boolean>;
		ontoggle?: (option: Choice) => void;
		placeholder?: string;
		empty?: string;
	} = $props();

	const dimensions = use_dimensions();
	let filter = $state('');

	let search = $derived(
		(query ?? filter).toLowerCase().replace(/^\//, ''),
	);

	let matches = $derived(
		onfilter
			? options
			: options.filter((option) =>
					option.label.startsWith('/')
						? option.label.slice(1).toLowerCase().startsWith(search)
						: `${option.label} ${option.search ?? ''}`
								.toLowerCase()
								.includes(search),
				),
	);

	let index = $derived(matches.length ? 0 : -1);

	let can_complete = $derived(
		!!oncomplete ||
			(query === undefined &&
				!onfilter &&
				options.some((option) => option.label.startsWith('/'))),
	);

	let count = $derived(
		Math.max(2, Math.min(8, Math.floor(dimensions.height / 3))),
	);

	let start = $derived(Math.max(0, index - count + 1));

	let footer_legend = $derived(
		options.find((option) => option.marker)?.legend,
	);

	let visible = $derived(matches.slice(start, start + count));

	// Provider headings only when more than one group is on offer.
	let grouped = $derived(
		new Set(options.map((option) => option.group).filter(Boolean))
			.size > 1,
	);

	function box(option: Choice) {
		const on = checked?.get(option.id);

		if (on === undefined) return '';

		return on ? '[x] ' : '[ ] ';
	}

	onKeyPress((key) => {
		if (key.defaultPrevented || key.ctrl || key.meta || key.shift)
			return;

		if (key.name === 'escape') onclose();
		else if (key.name === 'up' || key.name === 'down') {
			if (matches.length)
				index =
					(index + (key.name === 'down' ? 1 : -1) + matches.length) %
					matches.length;
		} else if (key.name === 'tab' && can_complete) {
			const option = matches[index];

			if (option && oncomplete) oncomplete(option);
			else if (option && query === undefined) filter = option.label;
		} else if (key.name === 'space' && ontoggle && !filter) {
			if (matches[index]) ontoggle(matches[index]);
		} else if (key.name === 'return' || key.name === 'kpenter') {
			if (matches[index]) onchoose(matches[index]);
		} else return;
		key.preventDefault();
	});
</script>

<box
	{title}
	titleColor={theme.accent}
	border
	borderColor={theme.border}
	backgroundColor={theme.surface}
	paddingX={1}
	flexShrink={0}
>
	{#if query === undefined}
		<input
			focused
			value={filter}
			{placeholder}
			onInput={(value) => {
				filter = value;
				onfilter?.(value);
			}}
			textColor={theme.text}
			focusedTextColor={theme.text}
			focusedBackgroundColor={theme.surface}
		/>
	{/if}
	{#each visible as option, i (option.id)}
		{#if grouped && (i === 0 || option.group !== visible[i - 1].group)}
			<text height={1} fg={theme.muted} content={option.group ?? ''}
			></text>
		{/if}
		<!-- pre: the two-column marker and group indent are spaces, which
		     <text> would otherwise collapse to one, shifting the row. -->
		<text
			height={1}
			whiteSpace="pre"
			fg={start + i === index ? theme.accent : theme.text}
			onMouseDown={(e) => {
				if (e.button === MouseButton.LEFT) onchoose(option);
			}}
			>{(start + i === index ? '› ' : '  ') +
				(grouped ? '  ' : '') +
				box(option) +
				option.label}{option.marker
				? ' ' + option.marker
				: ''}{option.description
				? ' · ' + option.description
				: ''}{#if option.hint}<span fg={theme.muted}
					>{' ' + option.hint}</span
				>{/if}</text
		>
	{:else}
		<text fg={theme.warning} content={empty}></text>
	{/each}
	<text
		fg={theme.muted}
		onMouseDown={(e) => {
			if (e.button === MouseButton.LEFT) onclose();
		}}
	>
		↑/↓ browse · {ontoggle ? 'Space toggle · ' : ''}{can_complete
			? 'Tab complete · '
			: ''}Enter choose · Esc close{footer_legend
			? ' · ' + footer_legend
			: ''}
	</text>
</box>
