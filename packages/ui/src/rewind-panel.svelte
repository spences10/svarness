<script lang="ts">
	import type { Turn } from '@svarness/core';
	import {
		clip_line,
		rewind_actions,
		type RewindChoice,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let {
		turns,
		theme,
		rows = 8,
		onchoose,
		onclose,
	}: {
		turns: readonly Turn[];
		theme: ThemeColors;
		// Turns shown before the list scrolls.
		rows?: number;
		onchoose: (turn_index: number, action: RewindChoice) => void;
		onclose: () => void;
	} = $props();

	const { Box, Text, Span, on_key } = get_primitives();

	// Newest first.
	const ordered = $derived(turns.toReversed());
	let selected = $state(0);

	const start = $derived(Math.max(0, selected - rows + 1));
	const text_width = 34;
	const files_width = 24;

	const pad = (text: string, width: number) => text.padEnd(width);

	const files_of = (turn: Turn) =>
		turn.files.length
			? clip_line(turn.files.join(', '), files_width)
			: '';

	function choose(action: RewindChoice) {
		const turn = ordered[selected];

		if (turn) onchoose(turn.index, action);
	}

	// A key leads to an action by name, or for a letter by what it types.
	on_key((key) => {
		if (key.ctrl || key.alt || key.shift) return false;

		if (key.name === 'escape') onclose();
		else if (key.name === 'up' || key.name === 'down') {
			if (ordered.length)
				selected =
					(selected +
						(key.name === 'down' ? 1 : -1) +
						ordered.length) %
					ordered.length;
		} else if (key.name === 'return') choose('files');
		else if (key.name === 'c') choose('conversation');
		else if (key.name === 'b') choose('branch');
		else return false;

		return true;
	});
</script>

<Box
	title=" Rewind "
	titleColor={theme.accent}
	border
	rounded
	borderColor={theme.accent}
	backgroundColor={theme.surface}
	paddingX={2}
	paddingY={1}
	width={72}
	flexShrink={0}
>
	{#each ordered.slice(start, start + rows) as turn, i (turn.index)}
		{@const active = start + i === selected}
		<Text
			pre
			fg={active ? theme.accent : theme.text}
			onclick={() => (selected = start + i)}
			>{(active ? '› ' : '  ') +
				pad(String(turn.index + 1), 3) +
				pad(
					clip_line(turn.user_text, text_width),
					text_width + 1,
				)}<Span fg={theme.muted}
				>{files_of(turn) ||
					(turn.changes_applied ? '' : 'no file changes')}</Span
			></Text
		>
	{:else}
		<Text fg={theme.warning} content="No turns to rewind to." />
	{/each}
	<Box marginTop={1}>
		<Text fg={theme.muted} content="Rewind to the selected turn:" />
	</Box>
	{#each rewind_actions as { key, label, action } (action)}
		<Text pre fg={theme.text} onclick={() => choose(action)}
			><Span fg={theme.accent}>{pad(key, 6)}</Span>{label}</Text
		>
	{/each}
	<Text
		fg={theme.muted}
		onclick={onclose}
		content="↑/↓ select · Esc cancel"
	/>
</Box>
